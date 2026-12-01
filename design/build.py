"""설계 md -> html (Calm UI 스타일). 본문은 md에서 그대로 옮긴다.

실행: python build.py [입력.md [출력.html]]   (기본 architecture.md. 출력 기본은 같은 이름의 .html. 경로는 이 폴더 기준)
만든 html의 본문 글자·mermaid 원문이 md와 다르면 html을 쓰지 않고 종료 코드 1.
지원 문법: #~### 제목, 문단, 목록(1단), 표, 코드 블록(mermaid/ts/yaml/bash/무지정), `코드`, **굵게**.

문서별 그림 데이터 diagrams-<이름>.js(architecture 는 diagrams.js)가 있으면 mermaid 대신 React 그림(diagrams-view.js)을
넣고, mermaid 블록과 그림 데이터의 노드·선·클러스터 라벨이 다르면 실패한다. 없으면 mermaid 로 그린다.
sequenceDiagram 은 항상 mermaid 로 그리고 대조하지 않는다.
DOCS 에 있는 문서끼리는 본문의 `이름.md`(뒤에 §N 이 오면 그 절)를 html 링크로 만든다.
"""
import base64
import difflib
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / (sys.argv[1] if len(sys.argv) > 1 else "architecture.md")
OUT = HERE / sys.argv[2] if len(sys.argv) > 2 else SRC.with_suffix(".html")
DOCS = ("architecture", "modules", "classes", "login-connect", "run-and-demo")  # 서로 링크하는 문서
WIDE = ("classes",)  # 그림이 넓어 목차를 위에 두는 문서
HEADING_IDS = set()
WARNINGS = []
DATA = HERE / ("diagrams.js" if SRC.stem == "architecture" else f"diagrams-{SRC.stem}.js")
REACT = DATA.exists()
KEPT_MERMAID = []  # React 모드에서도 mermaid 로 그리는 블록(sequenceDiagram). 대조하지 않는다
MERMAID_BLOCKS = {}  # 절 id → React 로 바꿀(모드가 꺼져 있으면 모든) mermaid 원문
STATUS = {"논의 중": "doing", "검토 중": "doing", "대기": "waiting", "확정": "fixed", "완료": "done"}


def esc(s):
    return html.escape(s, quote=False)


# ---------------------------------------------------------------- inline
MARK_WHOLE = re.compile(r"^(확정( \d+| 방향)?|제안|.+[은는] (제안|확정))$")
MARK_HEAD = re.compile(r"^(확정|제안)(:.*)$")
MARK_REF = re.compile(r"^(확정 \d+)(의 .*)$")


def badge(kind, text):
    cls = {"확정": "fixed", "제안": "proposed"}[kind]
    return f'<span class="badge {cls}">{text}</span>'


def mark_parens(text):
    """(확정), (제안, §8 쟁점 8), (확정: ...) 같은 괄호 안 표기를 배지로."""
    def repl(m):
        inner = m.group(1)
        segs = inner.split(", ")
        hit = False
        out = []
        for s in segs:
            plain = re.sub(r"<[^>]+>", "", s)
            if MARK_WHOLE.match(plain):
                kind = "제안" if plain.endswith("제안") else "확정"
                out.append(("badge", badge(kind, s)))
                hit = True
            elif MARK_HEAD.match(s):
                h = MARK_HEAD.match(s)
                out.append(("head", badge(h.group(1), h.group(1)) + f'<span class="vh">:</span>{h.group(2)[1:]}'))
                hit = True
            elif MARK_REF.match(s):
                r = MARK_REF.match(s)
                out.append(("head", badge("확정", r.group(1)) + r.group(2)))
                hit = True
            else:
                out.append(("plain", s))
        if not hit:
            return m.group(0)
        body = ""
        for i, (_, h) in enumerate(out):
            if i:
                both = out[i - 1][0] == "badge" and out[i][0] == "badge"
                body += '<span class="vh">, </span>' if both else ", "
            body += h
        if all(k == "badge" for k, _ in out):
            return f'<span class="marks"><span class="vh">(</span>{body}<span class="vh">)</span></span>'
        return f"({body})"

    return re.sub(r"\(((?:[^()]|\([^()]*\))*)\)", repl, text)


def doc_of(code):
    """`design/modules.md` 같은 표기가 가리키는 다른 설계 문서 이름."""
    m = re.fullmatch(r"(?:design/)?([\w-]+)\.md", code)
    return m.group(1) if m and m.group(1) in DOCS and m.group(1) != SRC.stem and (HERE / f"{m.group(1)}.md").exists() else None


def section_link(m, raw):
    sid = "s" + m.group(1).replace(".", "-")
    before = re.search("\x00(\\d+)\x00 $", m.string[: m.start()])
    if before and raw[int(before.group(1))].endswith(".md"):  # 다른 문서의 절
        doc = doc_of(raw[int(before.group(1))])
        if not doc or not re.search(rf"^##+ {re.escape(m.group(1))}[. ]", (HERE / f"{doc}.md").read_text(encoding="utf-8"), re.M):
            return m.group()
        return f'<a class="ref" href="{doc}.html#{sid}">{m.group()}</a>'
    external = re.search(r"(v\d+(\.\d+)*|\.md|structure-discussion|quant-eval-design) $", m.string[: m.start()])
    if external or sid not in HEADING_IDS:
        return m.group()
    return f'<a class="ref" href="#{sid}">{m.group()}</a>'


def inline(s, links=True):
    codes, raw = [], []

    def stash(m):
        text = m.group(1)
        raw.append(text)
        names = (["ko"] if re.search("[가-힣]", text) else []) + (["nw"] if len(text) <= 30 and " " not in text else [])
        attr = f' class="{" ".join(names)}"' if names else ""
        code = f"<code{attr}>{esc(text)}</code>"
        doc = doc_of(text) if links else None
        codes.append(f'<a class="ref" href="{doc}.html">{code}</a>' if doc else code)
        return f"\x00{len(codes) - 1}\x00"

    s = re.sub(r"`([^`]+)`", stash, s)
    s = esc(s)
    s = mark_parens(s)
    s = re.sub(r"\*\*(확정|제안)\*\*", lambda m: badge(m.group(1), m.group(1)), s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(
        r"(?<![A-Za-z_])(PASS|REVISE|REVIEW)(?![A-Za-z_])",
        lambda m: f'<span class="badge verdict {m.group(1).lower()}">{m.group(1)}</span>',
        s,
    )
    if links:
        s = re.sub(r"§(\d+(?:\.\d+)?)", lambda m: section_link(m, raw), s)
    return re.sub(r"\x00(\d+)\x00", lambda m: codes[int(m.group(1))], s)


# ---------------------------------------------------------------- code
def hl_ts(code):
    tok = re.compile(
        r"(?P<com>//[^\n]*)|(?P<str>'[^'\n]*'|`[^`\n]*`)|(?P<kw>\b(?:interface|function|const|type)\b)"
        r"|(?P<num>\b\d+(?:\.\d+)?\b)"
    )
    out = []
    for line in code.split("\n"):
        res, pos = "", 0
        is_decision = re.match(r"\s*decision:", line)
        is_prov = re.match(r"\s*provenance:", line)
        for m in tok.finditer(line):
            res += esc(line[pos:m.start()])
            kind, val = m.lastgroup, m.group()
            name = val.strip("'")
            if kind == "str" and is_decision and name in ("PASS", "REVISE", "REVIEW"):
                res += f'<span class="badge verdict {name.lower()}"><span class="q">\'</span>{name}<span class="q">\'</span></span>'
            elif kind == "str" and is_prov and name in ("code", "model", "unmeasured"):
                res += f'<span class="badge prov {name}"><span class="q">\'</span>{name}<span class="q">\'</span></span>'
            elif kind == "com":
                c = esc(val)
                c = re.sub(r"(?<=\()확정(?=:)", badge("확정", "확정"), c)
                c = re.sub(r"(?<=// )확정(?=:)", badge("확정", "확정"), c)
                res += f'<span class="t-com">{c}</span>'
            else:
                res += f'<span class="t-{kind}">{esc(val)}</span>'
            pos = m.end()
        out.append(res + esc(line[pos:]))
    return "\n".join(out)


def hl_hash(code, keys=False):
    out = []
    for line in code.split("\n"):
        m = re.search(r"(^|\s)#.*$", line)
        body, com = (line[: m.start()], line[m.start():]) if m else (line, "")
        h = esc(body)
        if keys:
            h = re.sub(r"(^\s*|[{,]\s*)([A-Za-z0-9_.]+)(:)", r'\1<span class="t-key">\2</span>\3', h)
        c = f'<span class="t-com">{esc(com)}</span>' if com else ""
        c = re.sub(r"(?<=\()확정(?=:)", badge("확정", "확정"), c)
        out.append(h + c)
    return "\n".join(out)


def code_block(lang, code):
    label = {"ts": "TypeScript", "yaml": "YAML", "bash": "Bash", "text": "", "": ""}.get(lang, lang)
    body = hl_ts(code) if lang == "ts" else hl_hash(code, keys=True) if lang == "yaml" else hl_hash(code) if lang == "bash" else esc(code)
    head = f'<div class="code-head" data-chrome><span>{label}</span><button type="button" class="soft copy">복사</button></div>'
    return f'<div class="code">{head}<pre><code>{body}</code></pre></div>'


def diagram(code, title):
    assert "</script" not in code
    source = f'<script type="text/plain" class="mmd">{code}</script></figure>'
    loading = '<div class="canvas" data-chrome>다이어그램을 그리고 있어요</div>'
    if REACT and code.lstrip().startswith("sequenceDiagram"):
        KEPT_MERMAID.append(code)
    else:
        key = slug(title)
        n = 2
        while key in MERMAID_BLOCKS:
            key, n = f"{slug(title)}#{n}", n + 1
        MERMAID_BLOCKS[key] = code
        if REACT:
            return f'<figure class="diagram" data-diagram="{key}">{loading}{source}'
    kind = ' sequence' if code.lstrip().startswith("sequenceDiagram") else ''
    return (
        f'<figure class="diagram{kind}" id="d{len(MERMAID_BLOCKS) + len(KEPT_MERMAID)}">'
        f'<div class="diagram-head" data-chrome><button type="button" class="soft zoom" aria-label="{esc(title)} 크게 보기">크게 보기</button></div>'
        f'{loading}{source}'
    )


# ---------------------------------------------------------------- block parser
def cells(row):
    return [c.strip() for c in row.strip().strip("|").split("|")]


def table(rows):
    head, body = cells(rows[0]), [cells(r) for r in rows[2:]]
    issues = "쟁점" in head and "제안" in head
    classes = ["issues"] if issues else []
    if not issues and all(len(r[0]) <= 2 for r in body):
        classes.append("num")
    if len(head) >= 7:
        classes.append("matrix")
    plain = lambda c: c.replace("**", "").replace("`", "")
    if not issues and max(len(plain(r[0])) for r in body) > 28:
        classes.append("prose")
    if head == ["컬럼", "타입", "제약", "설명"]:
        classes.append("schema")
    if head[0] == "코드":
        classes.append("codes")
    cls = " ".join(classes)
    h = f'<div class="table-wrap"><table class="{cls}"><thead><tr>'
    for i, c in enumerate(head):
        h += f"<th>{badge('제안', c) if issues and c == '제안' else inline(c)}</th>"
    h += "</tr></thead><tbody>"
    for r in body:
        assert len(r) == len(head), r
        h += "<tr>"
        for i, c in enumerate(r):
            v = inline(c)
            if head[i] == "상태" and i and c:
                if c in STATUS:
                    v = f'<span class="badge {STATUS[c]}">{v}</span>'
                else:
                    WARNINGS.append(f"배지가 정해지지 않은 상태 값: {c}")
            if issues and i == 0:
                v = f'<span class="badge issue"><span data-chrome>쟁점 </span>{v}</span>'
            short = ' class="short"' if len(plain(c)) <= 13 else ""
            h += f'<td{short} data-label="{esc(head[i])}">{v}</td>'
        h += "</tr>"
    return h + "</tbody></table></div>"


def slug(title):
    m = re.match(r"(\d+(?:\.\d+)?)", title)
    if not m:
        raise SystemExit(f"번호로 시작하지 않는 제목: {title}")
    return "s" + m.group(1).replace(".", "-")


def check_supported(lines):
    in_code = False
    for n, line in enumerate(lines, 1):
        if line.startswith("```"):
            in_code = not in_code
        elif not in_code and re.match(r"(####|>|\* |\s+([-*]|\d+\.) )|.*\[[^\]]+\]\([^)]+\)", line):
            raise SystemExit(f"{SRC.name}:{n} 지원하지 않는 문법: {line}")
    if in_code:
        raise SystemExit("닫히지 않은 코드 블록")


def parse(lines):
    title = ""
    intro, sections, toc = [], [], []
    buf = intro
    sub = ""
    open_sub = False
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("```"):
            lang = line[3:].strip()
            j = i + 1
            while not lines[j].startswith("```"):
                j += 1
            code = "\n".join(lines[i + 1 : j])
            buf.append(diagram(code, sub) if lang == "mermaid" else code_block(lang, code))
            i = j + 1
            continue
        m = re.match(r"^(#{1,3}) (.*)$", line)
        if m:
            level, text = len(m.group(1)), m.group(2)
            if level == 1:
                title = text
            elif level == 2:
                if open_sub:
                    buf.append("</div>")
                    open_sub = False
                sid = slug(text)
                sub = text
                buf = []
                sections.append((sid, buf))
                buf.append(f"<h2>{inline(text, links=False)}</h2>")
                toc.append((2, sid, text))
            else:
                if open_sub:
                    buf.append("</div>")
                sid = slug(text)
                sub = text
                open_sub = True
                buf.append(f'<div class="sub" id="{sid}"><h3>{inline(text, links=False)}</h3>')
                toc.append((3, sid, text))
            i += 1
            continue
        if line.startswith("|"):
            j = i
            while j < len(lines) and lines[j].startswith("|"):
                j += 1
            buf.append(table(lines[i:j]))
            i = j
            continue
        lm = re.match(r"^(- |\d+\. )", line)
        if lm:
            tag = "ul" if line.startswith("- ") else "ol"
            pat = r"^- " if tag == "ul" else r"^\d+\. "
            items = []
            while i < len(lines) and re.match(pat, lines[i]):
                items.append(f"<li>{inline(re.sub(pat, '', lines[i]))}</li>")
                i += 1
            buf.append(f"<{tag}>{''.join(items)}</{tag}>")
            continue
        if line.strip() in ("", "---"):
            i += 1
            continue
        rest = (x for x in lines[i + 1 :] if x.strip())
        cls = ' class="tname"' if line.startswith("`") and next(rest, "").startswith("|") else ""
        buf.append(f"<p{cls}>{inline(line)}</p>")
        i += 1
    if open_sub:
        buf.append("</div>")
    return title, intro, sections, toc


def toc_label(text):
    return esc(re.sub(r"\s*\([^()]*\)", "", text).replace("`", ""))


MD = SRC.read_text(encoding="utf-8")
LINES = MD.split("\n")
check_supported(LINES)
HEADING_IDS.update(slug(m.group(1)) for m in (re.match(r"^#{2,3} (.*)$", x) for x in LINES) if m)
title, intro, sections, toc = parse(LINES)

groups = []
for lv, sid, t in toc:
    if lv == 2 or not groups:
        groups.append("")
    groups[-1] += f'<a class="l{lv}" href="#{sid}">{toc_label(t)}</a>'
nav = "".join(f'<div class="toc-group">{g}</div>' for g in groups)

# 머리글: 작성 / 입력 자료 / 표기
head_html = f'<header class="card hero" id="top"><h1>{esc(title)}</h1>{"".join(intro)}</header>'
body_html = "".join(f'<section class="card" id="{sid}">{"".join(b)}</section>' for sid, b in sections)

CSS = r"""
@font-face{font-family:"CalmPretendard";font-weight:400;font-display:swap;src:url("../../CalmDesignSystem/assets/fonts/Pretendard-Regular.otf"),url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-Regular.woff2")}
@font-face{font-family:"CalmPretendard";font-weight:500;font-display:swap;src:url("../../CalmDesignSystem/assets/fonts/Pretendard-Medium.otf"),url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-Medium.woff2")}
@font-face{font-family:"CalmPretendard";font-weight:600;font-display:swap;src:url("../../CalmDesignSystem/assets/fonts/Pretendard-SemiBold.otf"),url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-SemiBold.woff2")}
@font-face{font-family:"CalmPretendard";font-weight:700;font-display:swap;src:url("../../CalmDesignSystem/assets/fonts/Pretendard-Bold.otf"),url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/web/static/woff2/Pretendard-Bold.woff2")}

/* calm_ui lib/src/foundation 토큰 */
:root{
  --page:#F2F4F6; --surface:#FFFFFF; --surface-subtle:#F9FAFB; --fill:#F2F4F6; --fill-hover:#E5E8EB; --divider:#F2F4F6;
  --text-strong:#191F28; --text-primary:#333D4B; --text-secondary:#6B7684; --text-tertiary:#8B95A1; --text-disabled:#B0B8C1; --icon-muted:#D1D6DB; --on-accent:#FFFFFF;
  --accent:#3182F6; --accent-pressed:#1B64DA; --accent-subtle:#E8F3FF; --accent-muted:#B8D6FC;
  --danger:#F04452; --danger-pressed:#D22030; --danger-subtle:#FFEEF0;
  --scrim:rgba(0,0,0,.4); --shadow-menu:rgba(0,0,0,.25);
  --xs:4px; --sm:8px; --md:12px; --lg:16px; --xl:24px; --xxl:32px; --page-x:40px; --page-y:28px; --card-gap:16px; --card-padding:28px;
  --r-sm:6px; --r-md:10px; --r-lg:12px; --r-xl:16px; --r-card:22px; --r-dialog:24px;
  --font:"CalmPretendard","Pretendard","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif;
  --mono:"Cascadia Mono",Consolas,Menlo,"Malgun Gothic",monospace;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:var(--page-y)}
body{margin:0;background:var(--page);color:var(--text-primary);font:500 15px/1.7 var(--font);letter-spacing:-.1px;font-variant-numeric:tabular-nums;word-break:keep-all;overflow-wrap:break-word}
.layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:var(--xl);max-width:1600px;margin:0 auto;padding:var(--page-y) var(--page-x)}
nav.toc{position:sticky;top:var(--page-y);align-self:start;max-height:calc(100vh - 2 * var(--page-y));overflow:auto;background:var(--surface);border-radius:var(--r-card);padding:var(--lg) var(--md)}
nav.toc .toc-title{font-size:12px;color:var(--text-tertiary);padding:0 var(--md) var(--sm)}
nav.toc a{display:block;text-decoration:none;border-radius:var(--r-md);padding:3px var(--md);line-height:1.45;transition:background .14s,color .14s,transform .11s}
nav.toc a.l2{font-size:14px;font-weight:600;color:var(--text-primary);margin-top:2px}
nav.toc a.l3{font-size:13px;font-weight:500;color:var(--text-tertiary);padding-left:26px}
nav.toc a:hover{background:var(--surface-subtle);color:var(--text-strong)}
nav.toc a:active{transform:scale(.97)}
nav.toc a.active{background:var(--accent-subtle);color:var(--accent-pressed);font-weight:700}
main{min-width:0;display:flex;flex-direction:column;gap:var(--card-gap)}
.card{background:var(--surface);border-radius:var(--r-card);padding:var(--card-padding) 32px}
h1{font-size:26px;line-height:1.35;font-weight:700;color:var(--text-strong);letter-spacing:-.6px;margin:0 0 var(--md)}
h2{font-size:20px;line-height:1.4;font-weight:700;color:var(--text-strong);letter-spacing:-.6px;margin:0 0 var(--lg)}
h3{font-size:17px;line-height:1.45;font-weight:700;color:var(--text-strong);letter-spacing:-.3px;margin:0 0 var(--md)}
h2 .badge,h3 .badge{position:relative;top:-2px}
.sub{margin-top:var(--xxl);padding-top:var(--xl);border-top:1px solid var(--divider)}
h2 + .sub{margin-top:0;padding-top:0;border-top:0}
p{margin:0 0 var(--lg)}
.card > :last-child,.sub > :last-child{margin-bottom:0}
.hero p{color:var(--text-secondary);font-size:14px;margin-bottom:var(--sm)}
ul,ol{margin:0 0 var(--lg);padding-left:20px}
li{margin:var(--sm) 0}
li::marker{color:var(--text-tertiary)}
strong{font-weight:700;color:var(--text-strong)}
a.ref{color:var(--accent-pressed);text-decoration:none;font-weight:600}
a.ref:hover{text-decoration:underline}
a.ref > code{color:var(--accent-pressed)}
code{font-family:var(--mono);font-size:.88em;letter-spacing:0}
:not(pre) > code{background:var(--fill);border-radius:var(--r-sm);padding:1px 4px;color:var(--text-primary);overflow-wrap:anywhere;word-break:break-word;-webkit-box-decoration-break:clone;box-decoration-break:clone}

:not(pre) > code.ko{font-family:var(--font);font-size:.93em;word-break:keep-all;overflow-wrap:normal}
:not(pre) > code.nw{white-space:nowrap}

/* 배지 (CalmTag). 색과 함께 글자·기호를 둔다 */
.badge{display:inline-block;font-family:var(--font);font-size:11.5px;font-weight:600;line-height:1.5;letter-spacing:-.1px;border-radius:var(--r-sm);padding:1px 7px;white-space:nowrap;vertical-align:1px;background:var(--fill);color:var(--text-secondary)}
.badge.fixed{background:var(--fill-hover);color:var(--text-primary)}
.badge.fixed::before{content:"✓ "}
.badge.proposed{background:var(--accent-subtle);color:var(--accent-pressed)}
.badge.proposed::before{content:"◇ "}
.badge.pass{background:var(--fill-hover);color:var(--text-primary)}
.badge.pass::before{content:"✓ "}
.badge.revise{background:var(--danger);color:var(--on-accent)}
.badge.revise::before{content:"✕ "}
.badge.review{background:var(--danger-subtle);color:var(--danger-pressed)}
.badge.review::before{content:"? "}
.badge.issue{background:var(--fill);color:var(--text-primary)}
.badge.doing{background:var(--accent-subtle);color:var(--accent-pressed)}
.badge.doing::before{content:"● "}
.badge.waiting{background:var(--fill-hover);color:var(--text-secondary)}
.badge.waiting::before{content:"○ "}
.badge.done::before{content:"✓ "}
.badge.prov.code{background:var(--text-secondary);color:var(--on-accent)}
.badge.prov.model{background:var(--accent-subtle);color:var(--accent-pressed)}
.badge.prov.unmeasured{background:var(--surface);color:var(--text-secondary);outline:1px dashed var(--text-disabled);outline-offset:-1px}
.marks .badge + .vh + .badge{margin-left:var(--xs)}
.vh{font-size:0}
.marks{margin:0 2px}

/* 표 */
.table-wrap{overflow-x:auto;margin:0 0 var(--lg);background:var(--surface-subtle);border-radius:var(--r-xl);padding:var(--xs) var(--sm)}
table{width:100%;border-collapse:collapse;font-size:14px;line-height:1.65}
th{text-align:left;font-size:12.5px;font-weight:600;color:var(--text-tertiary);padding:var(--md);border-bottom:1px solid var(--fill-hover);white-space:nowrap}
td{padding:var(--md);vertical-align:top;border-bottom:1px solid var(--fill-hover)}
tbody tr:last-child td{border-bottom:0}
tbody tr{transition:background .14s}
tbody tr:hover{background:var(--surface)}
td:first-child{font-weight:600;color:var(--text-strong);min-width:104px}
td:first-child code{overflow-wrap:normal;word-break:keep-all;white-space:nowrap}
td.short{white-space:nowrap}
table.prose td:first-child{font-weight:500;color:var(--text-primary)}
table.issues td:first-child{min-width:0;width:1%;white-space:nowrap}
table.issues th:first-child{width:1%}
table.issues td:nth-child(2){font-weight:600;color:var(--text-strong);width:22%}
table.issues td:nth-child(3){color:var(--text-secondary);width:37%}
table.num td:first-child,table.num th:first-child{width:1%;min-width:0;white-space:nowrap}
table.matrix{font-size:13.5px}
table.matrix th,table.matrix td{padding:var(--md) var(--sm)}
table.matrix td:first-child{min-width:0;white-space:nowrap}
/* 이어지는 표들의 열 위치를 맞춘다 */
table.schema{table-layout:fixed}
table.schema th:nth-child(1){width:208px}
table.schema th:nth-child(2){width:176px}
table.schema th:nth-child(3){width:28%}
table.codes th:first-child{width:280px}
/* 표 이름 줄: 앞 표와는 띄우고 자기 표에는 붙인다 */
p.tname{margin:var(--xxl) 0 var(--sm);color:var(--text-secondary);font-size:14px}
p.tname > code:first-child{background:none;padding:0;font-size:15px;font-weight:700;color:var(--text-strong)}
h3 + p.tname{margin-top:0}

/* 코드 */
.code{background:var(--surface-subtle);border-radius:var(--r-xl);margin:0 0 var(--lg);overflow:hidden}
.code-head{display:flex;justify-content:space-between;align-items:center;gap:var(--sm);padding:var(--sm) var(--sm) 0 var(--lg);font-size:12px;font-weight:600;color:var(--text-tertiary)}
.code pre{margin:0;padding:var(--sm) var(--lg) var(--lg);overflow-x:auto}
.code code{font-size:13px;line-height:1.75;color:var(--text-primary);word-break:normal;overflow-wrap:normal;white-space:pre}
.code .badge{font-family:var(--mono);vertical-align:0;line-height:1.4;padding:0 6px}
.code .q{opacity:.65}
.t-com{color:var(--text-secondary);font-family:var(--font);letter-spacing:0}
.t-kw{color:var(--text-strong);font-weight:700}
.t-str{color:var(--accent-pressed)}
.t-num,.t-key{color:var(--text-strong);font-weight:600}
button.soft{font:600 12.5px/1 var(--font);color:var(--text-primary);background:var(--fill);border:0;border-radius:var(--r-md);height:34px;padding:0 var(--md);cursor:pointer;transition:background .14s,transform .11s}
button.soft:hover{background:var(--fill-hover)}
button.soft:active{transform:scale(.97)}

/* 다이어그램 */
.diagram{margin:0 0 var(--xl);padding-top:var(--xs);background:var(--surface);border-radius:var(--r-xl)}
.diagram-head{display:flex;justify-content:flex-end;margin-bottom:var(--sm)}
.canvas{overflow-x:auto;text-align:center;color:var(--text-tertiary);font-size:13px}
.canvas svg{height:auto;display:block;margin:0 auto}
.diagram.sequence .canvas svg{min-width:880px}
.canvas.failed{color:var(--danger-pressed);background:var(--danger-subtle);border-radius:var(--r-xl);padding:var(--lg);text-align:left;white-space:pre-wrap}
dialog{border:0;border-radius:var(--r-dialog);padding:var(--lg);width:96vw;max-width:96vw;height:92vh;background:var(--surface);box-shadow:0 12px 40px var(--shadow-menu)}
dialog::backdrop{background:var(--scrim)}
dialog[open]{display:flex;flex-direction:column;gap:var(--md)}
dialog .bar{display:flex;justify-content:flex-end;gap:var(--sm)}
dialog .stage{flex:1;overflow:auto;outline:0}
dialog .stage svg{display:block;margin:0 auto;max-width:none!important;height:auto}

@media (max-width:1200px){
  .layout{display:flex;flex-direction:column;gap:var(--card-gap);padding:var(--lg)}
  main{display:contents}
  header.hero{order:-2}
  nav.toc{order:-1;align-self:stretch;position:static;max-height:none;columns:3 200px;column-gap:var(--lg)}
  nav.toc .toc-title{column-span:all}
  nav.toc .toc-group{break-inside:avoid}
}
/* 넓은 문서: 폭과 상관없이 목차를 위에 */
body.wide .layout{display:flex;flex-direction:column;gap:var(--card-gap)}
body.wide main{display:contents}
body.wide header.hero{order:-2}
body.wide nav.toc{order:-1;align-self:stretch;position:static;max-height:none;columns:4 200px;column-gap:var(--lg)}
body.wide nav.toc .toc-title{column-span:all}
body.wide nav.toc .toc-group{break-inside:avoid}
@media (max-width:860px){
  .card{padding:var(--xl) var(--lg)}
  table{min-width:640px}
  table.schema{min-width:720px}
  table.schema th:nth-child(1){width:190px}
  table.schema th:nth-child(2){width:146px}
  table.schema th:nth-child(3){width:24%}
}
@media print{nav.toc,.diagram-head,.copy{display:none}.layout{display:block;padding:0}.card{padding:var(--lg) 0}}
"""

JS = r"""
(() => {
  // 목차 스크롤 추적
  const links = [...document.querySelectorAll('nav.toc a')];
  const targets = links.map(a => document.getElementById(a.hash.slice(1)));
  let ticking = false;
  const spy = () => {
    ticking = false;
    let i = 0;
    targets.forEach((t, k) => { if (t.getBoundingClientRect().top <= 120) i = k; });
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) i = targets.length - 1;
    links.forEach((a, k) => {
      const on = k === i;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
    });
    const nav = document.querySelector('nav.toc'), a = links[i];
    if (a.offsetTop < nav.scrollTop || a.offsetTop + a.offsetHeight > nav.scrollTop + nav.clientHeight)
      nav.scrollTop = a.offsetTop - nav.clientHeight / 2;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }, { passive: true });
  addEventListener('resize', spy);
  spy();

  // 코드 복사
  document.querySelectorAll('button.copy').forEach(b => b.addEventListener('click', async () => {
    const text = b.closest('.code').querySelector('code').textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = '복사했어요'; }
    catch { b.textContent = '복사하지 못했어요'; }
    setTimeout(() => b.textContent = '복사', 1600);
  }));

  // 크게 보기
  const dlg = document.getElementById('zoom'), stage = dlg.querySelector('.stage');
  let scale = 1, base = 0;
  const apply = () => { const s = stage.querySelector('svg'); if (s) s.style.width = (base * scale) + 'px'; };
  document.querySelectorAll('button.zoom').forEach(b => b.addEventListener('click', () => {
    const svg = b.closest('.diagram').querySelector('.canvas svg');
    if (!svg) return;
    stage.replaceChildren();
    // 같은 id를 유지해야 mermaid가 svg에 넣은 스타일이 적용된다
    const copy = svg.cloneNode(true);
    stage.appendChild(copy);
    base = svg.viewBox.baseVal.width; scale = 1;
    dlg.showModal(); apply();
  }));
  dlg.querySelector('[data-act=in]').onclick = () => { scale *= 1.2; apply(); };
  dlg.querySelector('[data-act=out]').onclick = () => { scale /= 1.2; apply(); };
  dlg.querySelector('[data-act=close]').onclick = () => dlg.close();
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  // mermaid
  async function draw() {
    const figs = [...document.querySelectorAll('.diagram:not([data-diagram])')];
    const fail = (fig, msg) => { const c = fig.querySelector('.canvas'); c.classList.add('failed'); c.textContent = msg + '\n\n' + fig.querySelector('.mmd').textContent; };
    if (!window.mermaid) { figs.forEach(f => fail(f, '다이어그램 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.')); return; }
    // 글꼴이 준비된 뒤 그려야 글자 폭이 맞는다
    await Promise.all([400, 500, 600, 700].map(w => document.fonts.load(w + ' 14px CalmPretendard', '가A').catch(() => {})));
    const css = getComputedStyle(document.documentElement);
    const v = n => css.getPropertyValue(n).trim();
    const font = 'CalmPretendard, Pretendard, Malgun Gothic, sans-serif';
    mermaid.initialize({
      startOnLoad: false, theme: 'base', securityLevel: 'loose', fontFamily: font,
      flowchart: { curve: 'basis', htmlLabels: true, nodeSpacing: 28, rankSpacing: 30, padding: 10 },
      sequence: { mirrorActors: false, wrap: true, actorMargin: 24, width: 132, height: 44, messageMargin: 28, messageFontSize: 13, actorFontSize: 14, noteFontSize: 13, messageFontFamily: font, actorFontFamily: font, noteFontFamily: font },
      er: { useMaxWidth: true },
      themeVariables: {
        fontFamily: font, fontSize: '14px', background: v('--surface'),
        primaryColor: v('--fill'), primaryTextColor: v('--text-strong'), primaryBorderColor: v('--icon-muted'),
        secondaryColor: v('--surface-subtle'), secondaryBorderColor: v('--fill-hover'), secondaryTextColor: v('--text-primary'),
        tertiaryColor: v('--surface-subtle'), tertiaryBorderColor: v('--fill-hover'), tertiaryTextColor: v('--text-secondary'),
        lineColor: v('--text-disabled'), textColor: v('--text-primary'),
        mainBkg: v('--fill'), nodeBorder: v('--icon-muted'), clusterBkg: v('--surface-subtle'), clusterBorder: v('--fill-hover'), titleColor: v('--text-secondary'),
        edgeLabelBackground: v('--surface'),
        actorBkg: v('--fill'), actorBorder: v('--icon-muted'), actorTextColor: v('--text-strong'), actorLineColor: v('--fill-hover'),
        signalColor: v('--text-tertiary'), signalTextColor: v('--text-primary'),
        labelBoxBkgColor: v('--accent-subtle'), labelBoxBorderColor: v('--accent-muted'), labelTextColor: v('--accent-pressed'), loopTextColor: v('--text-secondary'),
        activationBkgColor: v('--fill-hover'), activationBorderColor: v('--icon-muted'),
        noteBkgColor: v('--surface-subtle'), noteBorderColor: v('--fill-hover'),
        attributeBackgroundColorOdd: v('--surface'), attributeBackgroundColorEven: v('--surface-subtle')
      },
      themeCSS: '.node rect,.node polygon{rx:10px;ry:10px} .cluster rect{rx:16px;ry:16px} rect.actor{rx:10px;ry:10px} .loopLine{stroke:' + v('--accent-muted') + '} .er.entityBox{rx:10px;ry:10px}'
    });
    let n = 0;
    for (const fig of figs) {
      const id = 'mmd-' + (++n), canvas = fig.querySelector('.canvas');
      try {
        const { svg } = await mermaid.render(id, fig.querySelector('.mmd').textContent);
        canvas.innerHTML = svg;
      } catch (e) { fail(fig, '다이어그램을 그리지 못했어요: ' + e.message); }
    }
    document.body.dataset.diagrams = document.querySelectorAll('.canvas svg').length;
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    spy();
  }
  draw();
})();
"""

mermaid_tail = f"""<dialog id="zoom" aria-label="다이어그램 크게 보기">
<div class="bar"><button type="button" class="soft" data-act="out">− 축소</button><button type="button" class="soft" data-act="in">+ 확대</button><button type="button" class="soft" data-act="close">닫기</button></div>
<div class="stage" tabindex="-1" autofocus></div>
</dialog>
<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script>
<script>{JS}</script>"""

if REACT:
    sys.path.insert(0, str(HERE))
    sys.dont_write_bytecode = True
    import diagrams_check

    data_js = DATA.read_text(encoding="utf-8")
    view_js = (HERE / "diagrams-view.js").read_text(encoding="utf-8")
    assert "</script" not in data_js + view_js
    specs = diagrams_check.load(data_js)
    icon_files = {p.stem: p for p in (HERE / "icons").glob("*.svg")}
    rows = diagrams_check.table_rows(LINES)
    errors = [f"[{k}] {DATA.name} 에 그림이 없음" for k in MERMAID_BLOCKS if k not in specs]
    errors += [f"[{k}] md 에 대응하는 mermaid 블록이 없음" for k in specs if k not in MERMAID_BLOCKS]
    for k, code in MERMAID_BLOCKS.items():
        if k not in specs:
            continue
        if code.lstrip().startswith("erDiagram"):
            found, warnings = diagrams_check.compare_erd(k, code, specs[k], LINES)
            errors += found
            WARNINGS.extend(warnings)
        elif code.lstrip().startswith("classDiagram"):
            errors += diagrams_check.compare_class(k, code, specs[k])
        else:
            errors += diagrams_check.compare(k, code, specs[k], rows, icon_files)
    if errors:
        print("그림 대조 실패: html을 쓰지 않음")
        print("\n".join(errors))
        sys.exit(1)
    used = sorted({i for s in specs.values() for n in s.get("nodes", []) for i in diagrams_check.icons_of(n)})
    icons = {n: "data:image/svg+xml;base64," + base64.b64encode(icon_files[n].read_bytes()).decode() for n in used}
    CSS += (HERE / "diagrams.css").read_text(encoding="utf-8")
    common = JS[: JS.index("  // 크게 보기")] + "})();\n"
    cdn = "".join(
        f'<script src="https://cdn.jsdelivr.net/npm/{p}"></script>\n'
        for p in ("react@18.3.1/umd/react.production.min.js", "react-dom@18.3.1/umd/react-dom.production.min.js", "htm@3.1.1/dist/htm.umd.js")
    )
    # mermaid 로 남긴 그림이 있으면 mermaid 쪽 스크립트(목차·복사·크게 보기 포함)를 넣는다
    base = mermaid_tail if KEPT_MERMAID else f"<script>{common}</script>"
    tail = f"""{cdn}{base}
<script>window.DIAGRAM_ICONS={json.dumps(icons)};</script>
<script>{data_js}</script>
<script>{view_js}</script>"""
else:
    tail = mermaid_tail

page = f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<style>{CSS}</style>
</head>
<body{' class="wide"' if SRC.stem in WIDE else ''}>
<div class="layout">
<nav class="toc" aria-label="목차"><div class="toc-title">목차</div>{nav}</nav>
<main>{head_html}{body_html}</main>
</div>
{tail}
</body>
</html>
"""


# ---------------------------------------------------------------- 원문 대조
class BodyText(HTMLParser):
    """<main> 안에서 data-chrome(화면 장치)을 뺀 글자와 mermaid 원문을 모은다."""

    VOID = {"meta", "br", "img", "input", "link", "hr"}

    def __init__(self):
        super().__init__()
        self.stack, self.out, self.mmd = [], [], []
        self.in_main = self.is_mmd = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "main":
            self.in_main = True
        if tag in self.VOID:
            return
        mmd = tag == "script" and a.get("class") == "mmd"
        if mmd:
            self.is_mmd = True
            self.mmd.append("")
        self.stack.append((tag, "data-chrome" in a or mmd))

    def handle_endtag(self, tag):
        if tag == "main":
            self.in_main = False
        if tag == "script":
            self.is_mmd = False
        while self.stack:
            if self.stack.pop()[0] == tag:
                break

    def handle_data(self, d):
        if self.is_mmd:
            self.mmd[-1] += d
        elif self.in_main and not any(skip for _, skip in self.stack):
            self.out.append(d)


def md_text(md):
    lines, in_code = [], False
    for line in re.sub(r"```mermaid\n.*?\n```\n", "", md, flags=re.S).split("\n"):
        if line.startswith("```"):
            in_code = not in_code
            continue
        if not in_code:
            if line == "---" or re.match(r"^\|[-| :]+\|$", line):
                continue
            line = re.sub(r"^(#{1,3} |- |\d+\. )", "", line)
            if line.startswith("|"):
                line = "".join(cells(line))
            line = line.replace("**", "").replace("`", "")
        lines.append(line)
    return "".join(lines)


parsed = BodyText()
parsed.feed(page)
want, got = (re.sub(r"\s+", "", s) for s in (md_text(MD), "".join(parsed.out)))
md_mmd = re.findall(r"```mermaid\n(.*?)\n```", MD, re.S)
if want != got or md_mmd != parsed.mmd:
    print("원문 대조 실패: html을 쓰지 않음. mermaid 일치:", md_mmd == parsed.mmd)
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, want, got, autojunk=False).get_opcodes():
        if op != "equal":
            print(op, repr(want[max(0, i1 - 20): i2 + 20]), "=>", repr(got[max(0, j1 - 20): j2 + 20]))
    sys.exit(1)

OUT.write_text(page, encoding="utf-8", newline="\n")
for w in WARNINGS:
    print("경고:", w)
print(f"생성: {OUT.name} · 본문 {len(got)}자 일치 · mermaid {len(md_mmd)}개 일치{' · React 그림 대조 통과' if REACT else ''} · 목차 {len(toc)}항목")
