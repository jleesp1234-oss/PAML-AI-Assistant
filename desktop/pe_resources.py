"""Replace the icon and version information of a Windows PE executable (here: electron.exe).

All existing resources are read, ICON / GROUP_ICON / VERSIONINFO are replaced with those of a .res
file compiled by llvm-rc, and the complete resource tree is written to a new section at the end of the
file; the resource data directory is pointed at it (the old section stays as dead bytes). Works for
unsigned PE32+ images, which is what Electron ships for Windows.

usage: python3 pe_resources.py in.exe new.res out.exe
"""
import struct, sys

RT_ICON, RT_GROUP_ICON, RT_VERSION = 3, 14, 16
align = lambda x, a: (x + a - 1) // a * a


class PE:
    def __init__(self, b):
        self.b = bytearray(b)
        b = self.b
        if b[:2] != b"MZ": raise ValueError("not an MZ file")
        self.pe = struct.unpack_from("<I", b, 0x3C)[0]
        if b[self.pe:self.pe + 4] != b"PE\0\0": raise ValueError("not a PE file")
        self.coff = self.pe + 4
        self.nsec, = struct.unpack_from("<H", b, self.coff + 2)
        self.optsize, = struct.unpack_from("<H", b, self.coff + 16)
        self.opt = self.coff + 20
        magic, = struct.unpack_from("<H", b, self.opt)
        if magic != 0x20B: raise ValueError("only PE32+ is supported")
        self.sec_align, self.file_align = struct.unpack_from("<II", b, self.opt + 32)
        self.size_headers, = struct.unpack_from("<I", b, self.opt + 60)
        self.ndirs, = struct.unpack_from("<I", b, self.opt + 108)
        self.dd = self.opt + 112
        cert_rva, cert_size = struct.unpack_from("<II", b, self.dd + 4 * 8)
        if cert_rva or cert_size: raise ValueError("signed executable: remove the signature first")
        self.sectab = self.opt + self.optsize
        self.sections = []
        for i in range(self.nsec):
            o = self.sectab + 40 * i
            name = bytes(b[o:o + 8]).rstrip(b"\0")
            vsize, va, rawsize, rawptr = struct.unpack_from("<IIII", b, o + 8)
            self.sections.append(dict(off=o, name=name, vsize=vsize, va=va, rawsize=rawsize, rawptr=rawptr))

    def rva2off(self, rva):
        for s in self.sections:
            if s["va"] <= rva < s["va"] + max(s["vsize"], s["rawsize"]):
                return s["rawptr"] + rva - s["va"]
        raise ValueError("RVA 0x%x not in any section" % rva)

    def read_resources(self):
        rva, size = struct.unpack_from("<II", self.b, self.dd + 2 * 8)
        base = self.rva2off(rva)
        b = self.b
        out = []

        def name_at(v):
            if v & 0x80000000:
                o = base + (v & 0x7FFFFFFF)
                n, = struct.unpack_from("<H", b, o)
                return bytes(b[o + 2:o + 2 + 2 * n]).decode("utf-16-le")
            return v

        def walk(off, path):
            nnamed, nid = struct.unpack_from("<HH", b, off + 12)
            for i in range(nnamed + nid):
                nm, data = struct.unpack_from("<II", b, off + 16 + 8 * i)
                key = name_at(nm)
                if data & 0x80000000:
                    walk(base + (data & 0x7FFFFFFF), path + [key])
                else:
                    drva, dsize, cp, _ = struct.unpack_from("<IIII", b, base + data)
                    o = self.rva2off(drva)
                    out.append((path[0], path[1], key, bytes(b[o:o + dsize]), cp))
        walk(base, [])
        return out


def read_res(path):
    """Entries of a Win32 .res file: (type, name, lang, data)."""
    b = open(path, "rb").read()
    o, out = 0, []
    def ident(o):
        if b[o:o + 2] == b"\xff\xff":
            return struct.unpack_from("<H", b, o + 2)[0], o + 4
        e = o
        while b[e:e + 2] != b"\0\0": e += 2
        return b[o:e].decode("utf-16-le"), e + 2
    while o + 8 <= len(b):
        dsize, hsize = struct.unpack_from("<II", b, o)
        t, p = ident(o + 8)
        n, p = ident(p)
        p = align(p - o, 4) + o
        _dv, _flags, lang, _v, _c = struct.unpack_from("<IHHII", b, p)
        data = b[o + hsize:o + hsize + dsize]
        if dsize or t != 0: out.append((t, n, lang, data))
        o = align(o + hsize + dsize, 4)
    return out


def build_rsrc(entries, sec_rva):
    """Serialize a resource tree (list of (type, name, lang, data, codepage)) for a section at sec_rva."""
    tree = {}
    for t, n, l, d, cp in entries:
        tree.setdefault(t, {}).setdefault(n, {})[l] = (d, cp)
    def order(keys):  # named entries first (sorted), then ids ascending
        return sorted([k for k in keys if isinstance(k, str)], key=lambda s: s.upper()) + sorted(k for k in keys if isinstance(k, int))
    # offsets
    off = 16 + 8 * len(tree)
    t_off, n_off, leaves = {}, {}, []
    for t in order(tree):
        t_off[t] = off; off += 16 + 8 * len(tree[t])
    for t in order(tree):
        for n in order(tree[t]):
            n_off[(t, n)] = off; off += 16 + 8 * len(tree[t][n])
    d_entry = {}
    for t in order(tree):
        for n in order(tree[t]):
            for l in order(tree[t][n]):
                d_entry[(t, n, l)] = off; off += 16
    strings = {}
    for t in order(tree):
        for k in [t] + list(tree[t]):
            if isinstance(k, str) and k not in strings:
                strings[k] = off; off += align(2 + 2 * len(k), 2)
    off = align(off, 8)
    d_off = {}
    for t in order(tree):
        for n in order(tree[t]):
            for l in order(tree[t][n]):
                d_off[(t, n, l)] = off; off += align(len(tree[t][n][l][0]), 8)
    buf = bytearray(off)
    def ent_name(k): return (0x80000000 | strings[k]) if isinstance(k, str) else k
    def write_dir(o, keys, target):
        nn = sum(isinstance(k, str) for k in keys)
        struct.pack_into("<IIHHHH", buf, o, 0, 0, 0, 0, nn, len(keys) - nn)
        for i, k in enumerate(keys):
            struct.pack_into("<II", buf, o + 16 + 8 * i, ent_name(k), target(k))
    write_dir(0, order(tree), lambda t: 0x80000000 | t_off[t])
    for t in order(tree):
        write_dir(t_off[t], order(tree[t]), lambda n, t=t: 0x80000000 | n_off[(t, n)])
        for n in order(tree[t]):
            write_dir(n_off[(t, n)], order(tree[t][n]), lambda l, t=t, n=n: d_entry[(t, n, l)])
            for l in order(tree[t][n]):
                d, cp = tree[t][n][l]
                struct.pack_into("<IIII", buf, d_entry[(t, n, l)], sec_rva + d_off[(t, n, l)], len(d), cp, 0)
                buf[d_off[(t, n, l)]:d_off[(t, n, l)] + len(d)] = d
    for k, o in strings.items():
        enc = k.encode("utf-16-le")
        struct.pack_into("<H", buf, o, len(k)); buf[o + 2:o + 2 + len(enc)] = enc
    return bytes(buf)


def patch(exe_in, res_in, exe_out):
    pe = PE(open(exe_in, "rb").read())
    old = pe.read_resources()
    new = read_res(res_in)
    replace = {t for t, *_ in new}
    entries = [e for e in old if e[0] not in replace] + [(t, n, l, d, 0) for t, n, l, d in new]
    b = pe.b
    last = max(pe.sections, key=lambda s: s["va"])
    va = align(last["va"] + max(last["vsize"], last["rawsize"]), pe.sec_align)
    blob = build_rsrc(entries, va)
    hdr = pe.sectab + 40 * pe.nsec
    first_raw = min(s["rawptr"] for s in pe.sections if s["rawptr"])
    if hdr + 40 > min(pe.size_headers, first_raw) or any(b[hdr:hdr + 40]):
        raise ValueError("no room for another section header")
    rawptr = align(len(b), pe.file_align)
    rawsize = align(len(blob), pe.file_align)
    b.extend(b"\0" * (rawptr - len(b)))
    b.extend(blob + b"\0" * (rawsize - len(blob)))
    # old resource section keeps its bytes but gets another name; the new one is ".rsrc"
    for s in pe.sections:
        if s["name"] == b".rsrc": b[s["off"]:s["off"] + 8] = b".oldrsrc"
    struct.pack_into("<8sIIIIIIHHI", b, hdr, b".rsrc", len(blob), va, rawsize, rawptr, 0, 0, 0, 0, 0x40000040)
    struct.pack_into("<H", b, pe.coff + 2, pe.nsec + 1)
    init, = struct.unpack_from("<I", b, pe.opt + 8)
    struct.pack_into("<I", b, pe.opt + 8, init + rawsize)
    struct.pack_into("<I", b, pe.opt + 56, align(va + len(blob), pe.sec_align))   # SizeOfImage
    struct.pack_into("<II", b, pe.dd + 2 * 8, va, len(blob))                         # resource directory
    struct.pack_into("<I", b, pe.opt + 64, 0)                                         # checksum (not needed for .exe)
    open(exe_out, "wb").write(b)
    return len(old), len(entries)


if __name__ == "__main__":
    n_old, n_new = patch(*sys.argv[1:4])
    print(f"resources: {n_old} before, {n_new} after")
