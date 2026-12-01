"""diagrams.js(React 그림 데이터)를 md의 mermaid 블록(ERD 는 §7.1 표까지)과 대조한다. 좌표·모양은 보지 않고 내용만 본다.

diagrams.js 형식: 주석 줄 뒤에 `window.DIAGRAMS = <엄격한 JSON>;`
키: mermaid 블록이 든 절의 id(s1, s3, s7-1 …). 같은 절의 둘째 블록부터 s1#2.
그림 하나:
  width, height, caption, minScale?, iconSize?
  clusters: [{id, label, x, y, w, h, members:[id], tone?: blue|white|dashed, extra?, jump?}]
            extra=true 는 mermaid에 없는 경계 표시. 최상위 항목만 담을 수 있다.
  nodes:    [{id, label, x, y, w?, h?, icon? 또는 icons?: [..], kind?: icon|block|cylinder, optional?, jump?}]
  numbered: true 면 '1 설명' 꼴 선 라벨의 번호를 배지로 그린다
  edges 의 emphasis(강조선), pill(라벨 안 강조할 말), breaks(라벨에서 이 말 앞 줄바꿈), labelSide(left|right: 라벨을 선 옆에), weak(노드·선을 보조로 흐리게)도 지원
  노드의 breaks, 그림의 flow(선 진하게)·legend, 클러스터의 chip(jump 가 가리키는 표 행에 있는 칸 값)
  edges:    [{from, to, label?, dotted?, arrow?, fromSide?, toSide?, mid?, fromShift?, toShift?,
              points?: [[x,y]...], labelAt?: [x,y,폭?], hideLabel?, jump?}]
  jump:     {"section": "s4"} 절로 이동, {"section": "s4-1", "row": "첫 칸 시작 글자"} 표의 행으로 이동

classDiagram 블록의 그림(type: "class"): width, height, minScale, caption, dots?: [[x,y]]
  classes:   [{id, x, y, w, stereotype?, members: [mermaid 의 멤버 줄 그대로]}]  (높이는 줄바꿈에 따라 계산)
  relations: [{from, to, type: extends|implements|depends|composes, a: [side, 거리], b: [side, 거리],
               via?: [[x,y]...]  (값 자리에 sx·sy·ex·ey 를 쓰면 시작·끝 좌표)}]  구현·상속은 자식이 from

erDiagram 블록의 그림(type: "erd"):
  width, height, cardWidth, minScale, caption
  tables:    [{id, ko, x, y, columns: [[컬럼, 타입, 한글 주석, "PK"|"FK"|""]]}]  (§7.1 표와 대조)
  relations: [{from, to, fromCard, toCard: one|zeroOne|zeroMany|oneMany, label, fk, labelAt: [x,y,left|center|right],
               fromSide/toSide: left|right + lane(세로 구간 x)  또는  bottom/top + fromX, toX, midY}]
"""
import json
import re
from collections import Counter

NODE = re.compile(r'\s*([A-Za-z_]\w*)(?:(?:\[\(|\(\[|\[\[|\{\{|\(\(|\[|\(|\{)"([^"]*)"(?:\)\]|\]\)|\]\]|\}\}|\)\)|\]|\)|\}))?')
LINK = re.compile(r'\s*(?:-- "([^"]*)" (-->|---)|-\. "([^"]*)" \.->|== "([^"]*)" ==>|(-->|---|-\.->|==>))(?:\|"?([^"|]*)"?\|)?')


def load(text):
    m = re.search(r"^window\.DIAGRAMS\s*=\s*", text, re.M)
    if not m:
        raise SystemExit("diagrams.js: `window.DIAGRAMS =` 줄이 없음")
    body = text[m.end():].rstrip().rstrip(";")
    try:
        return json.loads(body)
    except json.JSONDecodeError as e:
        raise SystemExit(f"diagrams.js: JSON 형식 오류 (데이터 {e.lineno}번째 줄): {e.msg}")


def parse_mermaid(code):
    lines = [x.strip() for x in code.split("\n") if x.strip() and not x.strip().startswith("%%")]
    if not re.match(r"(flowchart|graph) \w+$", lines[0]):
        raise SystemExit(f"대조를 지원하지 않는 mermaid 종류: {lines[0]}")
    nodes, groups, parent, edges, stack = {}, {}, {}, [], []

    def unsupported(line):
        raise SystemExit(f"대조를 지원하지 않는 mermaid 문법: {line}")

    def read_nodes(line, pos):
        found = []
        while True:
            m = NODE.match(line, pos)
            if not m:
                unsupported(line)
            nid, label = m.group(1), m.group(2)
            if nid not in nodes:
                nodes[nid] = None
                if stack:
                    parent[nid] = stack[-1]
            if label is not None:
                nodes[nid] = label
            found.append(nid)
            pos = m.end()
            amp = re.compile(r"\s*&").match(line, pos)
            if not amp:
                return found, pos
            pos = amp.end()

    for line in lines[1:]:
        sg = re.match(r'subgraph (\w+)(?:\["([^"]*)"\])?$', line)
        if sg:
            gid = sg.group(1)
            groups[gid] = sg.group(2) or gid
            if stack:
                parent[gid] = stack[-1]
            stack.append(gid)
            continue
        if line == "end":
            stack.pop()
            continue
        left, pos = read_nodes(line, 0)
        while pos < len(line):
            link = LINK.match(line, pos)
            if not link:
                unsupported(line)
            solid, solid_op, dot, thick, bare, piped = link.groups()
            op = solid_op or bare or ""
            right, pos = read_nodes(line, link.end())
            label = next((x for x in (solid, dot, thick, piped) if x is not None), "")
            dotted = dot is not None or op == "-.->"
            edges += [(a, b, label, dotted, op != "---") for a in left for b in right]
            left = right
    for gid in groups:
        nodes.pop(gid, None)
    return {k: (k if v is None else v) for k, v in nodes.items()}, groups, parent, edges


def table_rows(md_lines):
    """절 id → 그 절 표들의 행(칸을 | 로 이은 글자)."""
    rows, sid = {}, ""
    for line in md_lines:
        h = re.match(r"^#{2,3} (\d+(?:\.\d+)?)", line)
        if h:
            sid = "s" + h.group(1).replace(".", "-")
            rows.setdefault(sid, [])
        elif line.startswith("|") and not re.match(r"^\|[-| :]+\|$", line):
            cells = [c.strip().replace("**", "").replace("`", "") for c in line.strip().strip("|").split("|")]
            rows.setdefault(sid, []).append("|".join(cells))
    return rows


def icons_of(item):
    return item.get("icons") or ([item["icon"]] if item.get("icon") else [])


ERD_LINE = re.compile(r'^(\w+)\s+(\|\||\|o|\}o|\}\|)--(\|\||o\||o\{|\|\{)\s+(\w+)\s*:\s*"([^"]*)"$')
ERD_CARD = {"||": "one", "|o": "zeroOne", "o|": "zeroOne", "}o": "zeroMany", "o{": "zeroMany", "}|": "oneMany", "|{": "oneMany"}


def parse_erd(code):
    lines = [x.strip() for x in code.split("\n") if x.strip() and not x.strip().startswith("%%")]
    relations = []
    for line in lines[1:]:
        m = ERD_LINE.match(line)
        if not m:
            raise SystemExit(f"대조를 지원하지 않는 erDiagram 문법: {line}")
        a, left, right, b, label = m.groups()
        relations.append((a, b, ERD_CARD[left], ERD_CARD[right], label))
    return relations


def schema_tables(md_lines):
    """`이름`: 한글 이름 줄 뒤의 컬럼|타입|제약|설명 표 → {이름: (한글 이름, [(컬럼, 타입, 제약, 설명)])}."""
    tables, caption, current = {}, None, None
    for line in md_lines:
        head = re.match(r"^`(\w+)`: ([^.(]+)", line)
        if head:
            caption, current = (head.group(1), head.group(2).strip()), None
        elif line.startswith("|"):
            cells = [c.strip().replace("`", "").replace("**", "") for c in line.strip().strip("|").split("|")]
            if current:
                if not re.match(r"^\|[-| :]+\|$", line):
                    tables[current][1].append(tuple(cells))
            elif caption and cells == ["컬럼", "타입", "제약", "설명"]:
                current = caption[0]
                tables[current] = (caption[1], [])
        elif line.strip():
            caption = current = None
    return tables


def key_of(constraint):
    return "PK" if constraint.startswith("PK") else "FK" if constraint.startswith("FK") else ""


def compare_erd(key, code, spec, md_lines):
    """(오류, 경고). 관계의 양끝·카디널리티·이름과 §7.1 의 테이블·컬럼·타입·PK/FK 를 본다. 컬럼 주석은 요약이라 보지 않는다."""
    errors, warnings = [], []
    relations = parse_erd(code)
    md = schema_tables(md_lines)
    data = {t["id"]: t for t in spec.get("tables", [])}
    errors += [f"테이블 {t} 가 diagrams.js에 없음" for t in sorted(md.keys() - data.keys())]
    errors += [f"테이블 {t} 가 §7.1 표에 없음" for t in sorted(data.keys() - md.keys())]
    errors += [f"erDiagram 의 {t} 가 diagrams.js에 없음" for t in sorted({x for r in relations for x in r[:2]} - data.keys())]
    for name in sorted(md.keys() & data.keys()):
        ko, columns = md[name]
        if data[name]["ko"] != ko:
            errors.append(f"테이블 {name} 한글 이름 다름: md '{ko}' / diagrams.js '{data[name]['ko']}'")
        want = [(c[0], c[1], key_of(c[2])) for c in columns]
        got = [(c[0], c[1], c[3]) for c in data[name]["columns"]]
        errors += [f"{name}: 컬럼 {c} 가 diagrams.js에 없거나 다름" for c in want if c not in got]
        errors += [f"{name}: 컬럼 {c} 가 §7.1 표에 없거나 다름" for c in got if c not in want]
        if sorted(want) == sorted(got) and want != got:
            errors.append(f"{name}: 컬럼 순서가 §7.1 표와 다름")
        errors += [f"{name}.{c[0]}: 주석이 비어 있음" for c in data[name]["columns"] if not c[2]]

    want = Counter(relations)
    got = Counter((r["from"], r["to"], r["fromCard"], r["toCard"], r["label"]) for r in spec.get("relations", []))
    errors += [f"관계 {r} 가 diagrams.js에 없거나 다름" for r in (want - got)]
    errors += [f"관계 {r} 가 erDiagram 에 없음" for r in (got - want)]

    used = set()
    for r in spec.get("relations", []):
        columns = {c[0]: c for c in md.get(r["to"], ("", []))[1]}
        column = columns.get(r["fk"])
        if not column or not re.match(rf"FK → {r['from']}\b", column[2]):
            errors.append(f"관계 '{r['label']}': {r['to']}.{r['fk']} 가 {r['from']} 을 가리키는 FK 가 아님")
            continue
        used.add((r["to"], r["fk"]))
        optional = re.search(r"(?<!not )\bnull\b", column[2]) is not None
        if optional != (r["fromCard"] == "zeroOne"):
            warnings.append(f"{r['to']}.{r['fk']} 제약('{column[2]}')과 erDiagram 카디널리티({r['from']} 쪽 {r['fromCard']})가 어긋남")
    warnings += [
        f"{name}.{c[0]} 는 FK 인데 erDiagram 에 관계가 없음"
        for name, (_, columns) in md.items() for c in columns if key_of(c[2]) == "FK" and (name, c[0]) not in used
    ]
    return [f"[{key}] {x}" for x in errors], [f"[{key}] {x}" for x in warnings]


CLASS_REL = re.compile(r"^(\w+)\s+(\.\.>|\*--|<\|\.\.|<\|--)\s+(\w+)$")
CLASS_KIND = {"..>": ("depends", False), "*--": ("composes", False), "<|..": ("implements", True), "<|--": ("extends", True)}


def parse_class(code):
    """({이름: (stereotype, [멤버])}, [(from, to, 종류)]). 구현·상속은 자식이 from."""
    classes, relations, current = {}, [], None
    for line in (x.strip() for x in code.split("\n")):
        if not line or line.startswith("%%") or line == "classDiagram" or line.startswith("direction "):
            continue
        if current:
            if line == "}":
                current = None
            elif re.match(r"<<.+>>$", line):
                classes[current][0] = line[2:-2]
            else:
                classes[current][1].append(line)
            continue
        head = re.match(r"class (\w+)\s*(\{)?$", line)
        rel = CLASS_REL.match(line)
        if head:
            classes.setdefault(head.group(1), ["", []])
            current = head.group(1) if head.group(2) else None
        elif rel:
            a, op, b = rel.groups()
            kind, reverse = CLASS_KIND[op]
            a, b = (b, a) if reverse else (a, b)
            classes.setdefault(a, ["", []])
            classes.setdefault(b, ["", []])
            relations.append((a, b, kind))
        else:
            raise SystemExit(f"대조를 지원하지 않는 classDiagram 문법: {line}")
    return classes, relations


def compare_class(key, code, spec):
    classes, relations = parse_class(code)
    data = {c["id"]: c for c in spec.get("classes", [])}
    errors = [f"클래스 {c} 가 그림 데이터에 없음" for c in sorted(classes.keys() - data.keys())]
    errors += [f"클래스 {c} 가 mermaid에 없음" for c in sorted(data.keys() - classes.keys())]
    for name in sorted(classes.keys() & data.keys()):
        stereotype, members = classes[name]
        got = data[name]["members"]
        if data[name].get("stereotype", "") != stereotype:
            errors.append(f"{name} 스테레오타입 다름: mermaid '{stereotype}' / 데이터 '{data[name].get('stereotype', '')}'")
        errors += [f"{name}: 멤버 '{m}' 가 그림 데이터에 없음" for m in members if m not in got]
        errors += [f"{name}: 멤버 '{m}' 가 mermaid에 없음" for m in got if m not in members]
        if got != members and sorted(got) == sorted(members):
            errors.append(f"{name}: 멤버 순서·개수가 다름")
    want = Counter(relations)
    have = Counter((r["from"], r["to"], r["type"]) for r in spec.get("relations", []))
    errors += [f"관계 {r} 가 그림 데이터에 없음" for r in (want - have)]
    errors += [f"관계 {r} 가 mermaid에 없음" for r in (have - want)]
    return [f"[{key}] {x}" for x in errors]


def compare(key, code, spec, rows, icons):
    nodes, groups, parent, edges = parse_mermaid(code)
    errors = []
    data_nodes = {n["id"]: n for n in spec.get("nodes", [])}
    clusters = {g["id"]: g for g in spec.get("clusters", [])}
    real = {k: g for k, g in clusters.items() if not g.get("extra")}

    for kind, md, data in (("노드", nodes, data_nodes), ("클러스터", groups, real)):
        for i in sorted(md.keys() - data.keys()):
            errors.append(f"{kind} {i} 가 diagrams.js에 없음: {md[i]}")
        for i in sorted(data.keys() - md.keys()):
            errors.append(f"{kind} {i} 가 mermaid에 없음: {data[i]['label']}")
        for i in sorted(md.keys() & data.keys()):
            if md[i] != data[i]["label"]:
                errors.append(f"{kind} {i} 라벨 다름: mermaid '{md[i]}' / diagrams.js '{data[i]['label']}'")

    for gid, g in clusters.items():
        members = set(g.get("members", []))
        if g.get("extra"):
            nested = sorted(m for m in members if m in parent)
            if nested:
                errors.append(f"extra 클러스터 {gid}: 이미 다른 클러스터 안에 있는 항목 {nested}")
        elif gid in groups:
            want = {k for k, p in parent.items() if p == gid}
            if members != want:
                errors.append(f"클러스터 {gid} 구성 다름: mermaid {sorted(want)} / diagrams.js {sorted(members)}")

    def describe(edge):
        a, b, label, dotted, arrow = edge
        return f"선 {a}→{b} '{label}'" + (" (점선)" if dotted else "") + ("" if arrow else " (화살표 없음)")

    want = Counter(edges)
    got = Counter((e["from"], e["to"], e.get("label", ""), bool(e.get("dotted")), e.get("arrow", True)) for e in spec.get("edges", []))
    errors += [describe(e) + " 가 diagrams.js에 없거나 다름" for e in (want - got)]
    errors += [describe(e) + " 가 mermaid에 없음" for e in (got - want)]

    items = [*clusters.values(), *data_nodes.values(), *spec.get("edges", [])]
    for item in items:
        jump = item.get("jump")
        errors += [f"아이콘 파일 없음: icons/{i}.svg" for i in icons_of(item) if i not in icons]
        pill = item.get("pill")
        if pill and pill not in item.get("label", ""):
            errors.append(f"pill '{pill}' 이 라벨에 없음: '{item.get('label', '')}'")
        if jump:
            if jump["section"] not in rows:
                errors.append(f"jump 대상 절 없음: {jump['section']}")
            elif "row" in jump and not any(c.startswith(jump["row"]) for c in rows[jump["section"]]):
                errors.append(f"jump 대상 행 없음: {jump['section']} 절의 표에 '{jump['row']}'")
    for g in clusters.values():
        chip, jump = g.get("chip"), g.get("jump", {})
        if chip and not any(
            r.startswith(jump.get("row", "\0")) and chip in r.split("|") for r in rows.get(jump.get("section"), [])
        ):
            errors.append(f"클러스터 {g['id']} 의 chip '{chip}' 이 표의 '{jump.get('row')}' 행에 없음")
    return [f"[{key}] {x}" for x in errors]
