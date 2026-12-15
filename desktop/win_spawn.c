/* Windows build of mcmctree only (desktop/build_native.sh links it with -Wl,--wrap=system).
 *
 * For the approximate likelihood (usedata = 3) mcmctree calls system("baseml tmp0001.ctl") or
 * system("codeml tmp0001.ctl"). The C runtime's system() starts cmd.exe, which then searches the current
 * folder and PATH for the program. Antivirus programs (e.g. AhnLab V3) treat an unsigned program that starts
 * cmd.exe, or programs started from the temporary folder, as suspicious.
 *
 * This replacement starts baseml.exe / codeml.exe from the folder of mcmctree.exe itself with CreateProcessW:
 * no cmd.exe, nothing copied to or run from the temporary folder. The child inherits the console handles, so its
 * screen output still reaches the app's Run tab, and it is part of the process tree that Stop ends.
 * Any other command falls back to the C runtime's system(). The PAML sources are not changed.
 */
#include <windows.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

int __real_system(const char *cmd);

int __wrap_system(const char *cmd)
{
  if (!cmd) return __real_system(cmd);
  const char *p = cmd;
  while (*p == ' ' || *p == '\t') p++;
  const char *e = p;
  while (*e && *e != ' ' && *e != '\t') e++;
  size_t n = (size_t)(e - p);
  if (!((n == 6 && (!strncmp(p, "baseml", 6) || !strncmp(p, "codeml", 6))))) return __real_system(cmd);

  wchar_t exe[4 * MAX_PATH];
  DWORD len = GetModuleFileNameW(NULL, exe, 4 * MAX_PATH);
  if (len == 0 || len >= 4 * MAX_PATH - 16) return __real_system(cmd);
  wchar_t *slash = wcsrchr(exe, L'\\');
  if (!slash) return __real_system(cmd);
  slash[1] = 0;
  wchar_t prog[8];
  MultiByteToWideChar(CP_ACP, 0, p, (int)n, prog, 8);
  prog[n] = 0;
  wcscat(exe, prog);
  wcscat(exe, L".exe");
  if (GetFileAttributesW(exe) == INVALID_FILE_ATTRIBUTES) return __real_system(cmd);

  /* command line: "<full path>" + the arguments as mcmctree wrote them (e.g. " tmp0001.ctl") */
  wchar_t args[1024];
  int na = MultiByteToWideChar(CP_ACP, 0, e, -1, args, 1024);
  if (na <= 0) return __real_system(cmd);
  wchar_t line[4 * MAX_PATH + 1100];
  _snwprintf(line, sizeof line / sizeof line[0], L"\"%ls\"%ls", exe, args);
  line[sizeof line / sizeof line[0] - 1] = 0;

  fflush(NULL);   /* mcmctree's own output first, as with system() */
  STARTUPINFOW si;
  PROCESS_INFORMATION pi;
  ZeroMemory(&si, sizeof si);
  si.cb = sizeof si;
  si.dwFlags = STARTF_USESTDHANDLES;          /* same stdout/stderr as mcmctree (the app's pipe) */
  si.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
  si.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
  si.hStdError = GetStdHandle(STD_ERROR_HANDLE);
  ZeroMemory(&pi, sizeof pi);
  if (!CreateProcessW(exe, line, NULL, NULL, TRUE, 0, NULL, NULL, &si, &pi)) return __real_system(cmd);
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 1;
  GetExitCodeProcess(pi.hProcess, &code);
  CloseHandle(pi.hThread);
  CloseHandle(pi.hProcess);
  return (int)code;
}
