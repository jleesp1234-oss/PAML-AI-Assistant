/* system() for WebAssembly: mcmctree (usedata = 3) runs "baseml tmp0001.ctl" or "codeml tmp0001.ctl".
   The browser host runs that program in the same in-memory file system and returns its exit code. */
#include <string.h>
__attribute__((import_module("env"), import_name("paml_host_system"))) int paml_host_system(const char *cmd, int len);
int system(const char *cmd){ if(!cmd) return 1; return paml_host_system(cmd, (int)strlen(cmd)); }
