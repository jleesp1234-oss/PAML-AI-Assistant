# Markdown → knowledge-base entries, shared by pamltut.py (PAML tutorials) and wiki.py (PAML Wiki): sections at
# headings (# to ####; headings inside ``` code blocks are shell comments and are ignored), long sections in parts of
# about 3,000 characters, Markdown cleaned (images and HTML removed, $\\omega$ → ω, long code blocks shortened).
import re

GREEK = {"omega": "ω", "Omega": "Ω", "alpha": "α", "beta": "β", "kappa": "κ", "sigma": "σ", "mu": "μ", "lambda": "λ", "theta": "θ",
         "chi": "χ", "Delta": "Δ", "delta": "δ", "pi": "π", "rho": "ρ", "tau": "τ", "psi": "ψ", "infty": "∞", "cdot": "·", "leq": "≤", "geq": "≥", "times": "×", "sim": "~", "ln": "ln"}

def tex(m):
    t = m.group(1).replace("\\$", "")
    t = re.sub(r"\\frac\{([^{}]*)\}\{([^{}]*)\}", r"(\1)/(\2)", t)
    t = re.sub(r"\\(text|mathrm|textrm|mathit)\{([^{}]*)\}", r"\2", t)
    t = re.sub(r"\\([A-Za-z]+)", lambda x: GREEK.get(x.group(1), x.group(1)), t)
    t = re.sub(r"_\{([^{}]*)\}|_(\w)", lambda x: x.group(1) or x.group(2), t)
    t = re.sub(r"\^\{([^{}]*)\}|\^(\w)", lambda x: "^" + (x.group(1) or x.group(2)), t)
    return t.replace("{", "").replace("}", "")

def clean(text):
    out, code = [], None
    for line in text.split("\n"):
        if line.strip().startswith("```"):
            if code is None: code = []
            else:   # long command blocks are shortened: the full block is in the tutorial
                keep = code[:12] + (["…"] if len(code) > 12 else [])
                out.append("\n".join(keep)); out.append(""); code = None
            continue
        if code is not None: code.append(line.rstrip()); continue
        out.append(line)
    t = "\n".join(out)
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", t)                         # images
    t = re.sub(r"<[^>]+>", "", t)                                       # HTML
    t = re.sub(r"\[([^\]]+)\]\((?!https?:)[^)]*\)", r"\1", t)           # relative links → text
    t = re.sub(r"\$\$?([^$\n]+?)\\?\$\$?", tex, t)                      # $\omega=dN/dS$ → ω=dN/dS
    t = re.sub(r"^>\s?\[!(NOTE|IMPORTANT|TIP|WARNING|CAUTION)\]\s*$", r"\1:", t, flags=re.M)
    t = re.sub(r"^>+\s?", "", t, flags=re.M)
    t = re.sub(r"\n{3,}", "\n\n", t)
    return t.strip()

def slug(h):
    return re.sub(r"[^\w\- ]", "", h.lower().replace("`", "")).strip().replace(" ", "-")


def split_md(text, src, cat, who, url_of):
    """url_of(heading) → link to the section (heading "" for the text before the first heading)."""
    entries = []
    path, secs, cur, fence = [], [], ["", [], ""], False
    for line in text.split("\n"):
        if line.strip().startswith("```"): fence = not fence
        m = None if fence else re.match(r"^(#{1,4})\s+(.+?)\s*$", line)
        if m:
            secs.append((cur[0], "\n".join(cur[1]), cur[2]))
            lvl, head = len(m.group(1)), m.group(2).strip()
            path = path[:lvl - 1] + [""] * max(0, lvl - 1 - len(path)) + [head]
            cur = [" › ".join(h.replace("`", "") for h in path[1:] if h) or head.replace("`", ""), [], head]
        else: cur[1].append(line)
    secs.append((cur[0], "\n".join(cur[1]), cur[2]))
    for sec, body, head in secs:
        a = clean(body)
        if len(re.sub(r"\s", "", a)) < 120: continue
        chunks, c = [], ""
        for p in a.split("\n\n"):
            if c and len(c) + len(p) > 3000: chunks.append(c); c = ""
            c += ("\n\n" if c else "") + p
        if c: chunks.append(c)
        for i, ch in enumerate(chunks):
            q = re.sub(r"\*\*|__|:[a-z_]+:\s*", "", sec or cat).strip()
            if len(chunks) > 1:   # parts of a long section are named after the variables they explain, if any
                vs = list(dict.fromkeys(re.findall(r"(?m)^\s*[*-]\s+`([A-Za-z_][\w]*)`", ch)))
                q += f" (part {i + 1} of {len(chunks)}" + (": " + ", ".join(vs[:5]) + (" …" if len(vs) > 5 else "") if vs else "") + ")"
            entries.append({"src": src, "cat": cat, "q": q,
                            "a": ch, "who": who, "url": url_of(head)})
    return entries
