// diagrams.js 데이터를 React(UMD) + htm 으로 그린다. 그림별 내용·좌표는 여기에 두지 않는다.
// 모양: 아이콘 노드 + 아래 라벨, 연한 파랑 둥근 클러스터(좌상단 제목), 회색 직각 선, 하단 캡션.
// type 'erd' 는 테이블 카드 + 직각 선 + crow's foot, type 'class' 는 클래스 카드 + UML 관계로 따로 그린다.
(() => {
  const figures = [...document.querySelectorAll('figure[data-diagram]')];
  if (!window.React || !window.ReactDOM || !window.htm) {
    figures.forEach(f => {
      const c = f.querySelector('.canvas');
      c.classList.add('failed');
      c.textContent = '다이어그램 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.\n\n' + f.querySelector('.mmd').textContent;
    });
    return;
  }
  const { useState, useRef, useLayoutEffect, createElement } = React;
  const html = htm.bind(createElement);
  const ICONS = window.DIAGRAM_ICONS ?? {};
  const LINE = 18; // 라벨 한 줄 높이
  const lines = label => label.split('<br/>');
  const iconsOf = item => item.icons ?? (item.icon ? [item.icon] : []);
  const ICON_GAP = 10;

  // 노드·클러스터의 상자와 선이 붙는 자리를 계산한다
  function boxOf(item, kind, iconSize) {
    if (kind === 'cluster' || item.kind === 'block') return { x: item.x, y: item.y, w: item.w, h: item.h, solid: true };
    const w = item.w ?? 140;
    const count = iconsOf(item).length;
    const h = item.h ?? (count ? iconSize + 6 : 0) + LINE * lines(item.label).length + (item.optional || item.weak ? 8 : 0);
    return { x: item.x, y: item.y, w, h, solid: !count || !!item.weak, iconSize, iconWidth: count * iconSize + Math.max(0, count - 1) * ICON_GAP };
  }

  function anchor(box, side, shift = 0) {
    const cx = box.x + box.w / 2;
    // 아이콘 노드의 좌우 연결점은 라벨 상자가 아니라 아이콘 옆이다
    const cy = box.solid ? box.y + box.h / 2 : box.y + box.iconSize / 2;
    const half = box.solid ? box.w / 2 : box.iconWidth / 2 + 8;
    const gap = box.solid ? 0 : 3;
    if (side === 'left') return [cx - half - gap, cy + shift];
    if (side === 'right') return [cx + half + gap, cy + shift];
    if (side === 'top') return [cx + shift, box.y - gap];
    return [cx + shift, box.y + box.h + gap];
  }

  // 직각 선
  function route(edge, a, b) {
    if (edge.points) return edge.points;
    const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2);
    const flat = Math.abs(dx) >= Math.abs(dy);
    const from = edge.fromSide ?? (flat ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'bottom' : 'top'));
    const to = edge.toSide ?? (flat ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'top' : 'bottom'));
    const p = anchor(a, from, edge.fromShift), q = anchor(b, to, edge.toShift);
    const horizontal = s => s === 'left' || s === 'right';
    if (from === to) {
      const out = from === 'left' || from === 'top' ? -1 : 1;
      const k = horizontal(from) ? 0 : 1;
      const m = edge.mid ?? (out < 0 ? Math.min(p[k], q[k]) : Math.max(p[k], q[k])) + out * 24;
      return horizontal(from) ? [p, [m, p[1]], [m, q[1]], q] : [p, [p[0], m], [q[0], m], q];
    }
    if (horizontal(from) && horizontal(to)) {
      if (Math.abs(p[1] - q[1]) < 1) return [p, q];
      const m = edge.mid ?? (p[0] + q[0]) / 2;
      return [p, [m, p[1]], [m, q[1]], q];
    }
    if (!horizontal(from) && !horizontal(to)) {
      if (Math.abs(p[0] - q[0]) < 1) return [p, q];
      const m = edge.mid ?? (p[1] + q[1]) / 2;
      return [p, [p[0], m], [q[0], m], q];
    }
    return horizontal(from) ? [p, [q[0], p[1]], q] : [p, [p[0], q[1]], q];
  }

  function middle(points) {
    let best = 0, length = -1;
    for (let i = 0; i + 1 < points.length; i++) {
      const l = Math.abs(points[i + 1][0] - points[i][0]) + Math.abs(points[i + 1][1] - points[i][1]);
      if (l > length) { best = i; length = l; }
    }
    return [(points[best][0] + points[best + 1][0]) / 2, (points[best][1] + points[best + 1][1]) / 2];
  }

  function jumpTo(jump) {
    const target = document.getElementById(jump.section);
    if (!target) return;
    if (!jump.row) { target.scrollIntoView({ behavior: 'smooth' }); return; }
    const row = [...target.querySelectorAll('tbody tr')].find(r => r.cells[0].textContent.trim().startsWith(jump.row));
    if (!row) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    row.classList.remove('flash');
    void row.offsetWidth;
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 2200);
  }

  const clickable = jump => jump ? {
    role: 'button', tabIndex: 0, title: '해당 설명으로 이동',
    onClick: () => jumpTo(jump),
    onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jumpTo(jump); } },
  } : {};

  const Icon = ({ name, size }) => ICONS[name] && html`<img className="dg-icon" src=${ICONS[name]} width=${size} height=${size} alt="" />`;

  // 선 라벨 내용: 번호 흐름이면 번호 배지, pill 이 있으면 그 말만 칩으로 (괄호는 화면에서 뺀다)
  // breaks 에 적은 말 앞에서 줄을 바꾼다
  const wrapAt = (text, marks = []) => marks.reduce((rows, mark) => rows.flatMap(t => {
    const at = t.indexOf(mark);
    return at > 0 ? [t.slice(0, at).trim(), t.slice(at)] : [t];
  }), lines(text));
  const stack = rows => html`<span className="dg-rows">${rows.map((t, k) => html`<span key=${k}>${t}</span>`)}</span>`;

  function labelBody(edge, numbered) {
    const step = numbered && edge.label.match(/^(\d+)\s+(.*)$/);
    if (step) return html`<b className="dg-step">${step[1]}</b>${stack(wrapAt(step[2], edge.breaks))}`;
    if (edge.pill && edge.label.includes(edge.pill)) {
      const rest = edge.label.replace(`(${edge.pill})`, '').replace(edge.pill, '').trim();
      return html`<b className="dg-pill">${edge.pill}</b><span>${rest}</span>`;
    }
    return stack(wrapAt(edge.label, edge.breaks));
  }

  function Diagram({ spec, uid }) {
    const [active, setActive] = useState(null); // {id} 또는 {edge}
    const [scale, setScale] = useState(1);
    const wrap = useRef(null);

    useLayoutEffect(() => {
      const fit = () => setScale(Math.max(spec.minScale ?? 0.75, Math.min(1, wrap.current.clientWidth / spec.width)));
      fit();
      const observer = new ResizeObserver(fit);
      observer.observe(wrap.current);
      return () => observer.disconnect();
    }, []);

    const iconSize = spec.iconSize ?? 56;
    const clusters = spec.clusters ?? [], nodes = spec.nodes ?? [], edges = spec.edges ?? [];
    const boxes = {};
    clusters.forEach(c => { boxes[c.id] = boxOf(c, 'cluster', iconSize); });
    nodes.forEach(n => { boxes[n.id] = boxOf(n, 'node', iconSize); });
    const paths = edges.map(e => route(e, boxes[e.from], boxes[e.to]));

    const lit = new Set(), litEdges = new Set();
    if (active) {
      edges.forEach((e, i) => {
        if (i === active.edge || e.from === active.id || e.to === active.id) { litEdges.add(i); lit.add(e.from); lit.add(e.to); }
      });
      if (active.id) lit.add(active.id);
    }
    // 연결이 하나도 없는 대상에 올리면 흐리게 하지 않는다
    const dimming = litEdges.size > 0;
    const state = on => !active ? '' : on ? ' on' : dimming ? ' dim' : '';
    const kind = e => e.weak ? 'weak' : e.emphasis ? 'strong' : spec.numbered || spec.flow ? 'core' : '';
    const over = value => ({ onMouseEnter: () => setActive(value), onMouseLeave: () => setActive(null), onFocus: () => setActive(value), onBlur: () => setActive(null) });
    const at = b => ({ left: b.x, top: b.y, width: b.w, height: b.h });

    return html`
      <div className="dg">
        <div className="dg-scroll" ref=${wrap}>
          <div className="dg-sizer" style=${{ width: spec.width * scale, height: spec.height * scale }}>
            <div className="dg-canvas" style=${{ width: spec.width, height: spec.height, transform: `scale(${scale})` }}>
              ${clusters.map(c => html`
                <div key=${c.id} data-id=${c.id} className=${`dg-cluster ${c.tone ?? 'blue'}`} style=${at(boxes[c.id])}>
                  <span className=${'dg-cluster-head' + (c.chipBelow ? ' stacked' : '')}>
                    <span className=${'dg-cluster-title' + (c.jump ? ' jump' : '')} ...${over({ id: c.id })} ...${clickable(c.jump)}>${c.label}</span>
                    ${c.chip && html`<span className="dg-chip jump" ...${clickable(c.jump)}>${c.chip}</span>`}
                  </span>
                </div>`)}
              <svg className="dg-lines" width=${spec.width} height=${spec.height} aria-hidden="true">
                <defs>
                  ${['', 'on', 'strong', 'core', 'weak'].map(k => html`
                    <marker key=${k} id=${`${uid}-head${k}`} className=${'dg-head ' + k} viewBox="0 0 12 8" refX="12" refY="4" markerWidth="11" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
                      <path d="M0,0 L12,4 L0,8 Z" />
                    </marker>`)}
                </defs>
                ${edges.map((e, i) => html`
                  <path key=${i} data-edge=${i} className=${`dg-line ${kind(e)}${e.dotted ? ' dotted' : ''}${state(litEdges.has(i))}`}
                    d=${'M' + paths[i].map(p => p.join(',')).join(' L')}
                    markerEnd=${e.arrow === false ? null : `url(#${uid}-head${litEdges.has(i) ? 'on' : kind(e)})`} />`)}
              </svg>
              ${nodes.map(n => {
                const [title, ...sub] = wrapAt(n.label, n.breaks);
                const block = n.kind === 'block';
                return html`
                  <div key=${n.id} data-id=${n.id} tabIndex="0" style=${at(boxes[n.id])}
                    className=${`dg-node${block ? ' block' : ''}${n.kind === 'cylinder' ? ' cylinder' : !iconsOf(n).length && !block ? ' plain' : ''}${n.optional ? ' optional' : ''}${n.weak ? ' weak' : ''}${n.jump ? ' jump' : ''}${state(lit.has(n.id))}`}
                    ...${over({ id: n.id })} ...${clickable(n.jump)}>
                    ${n.kind === 'cylinder' && html`
                      <svg className="dg-cylinder" width=${boxes[n.id].w} height=${boxes[n.id].h} aria-hidden="true">
                        <path d=${`M1,11 V${boxes[n.id].h - 11} A${boxes[n.id].w / 2 - 1},10 0 0 0 ${boxes[n.id].w - 1},${boxes[n.id].h - 11} V11`} />
                        <ellipse cx=${boxes[n.id].w / 2} cy="11" rx=${boxes[n.id].w / 2 - 1} ry="10" />
                      </svg>`}
                    ${iconsOf(n).length > 0 && html`<span className="dg-icons">${iconsOf(n).map(name => html`<${Icon} key=${name} name=${name} size=${iconSize} />`)}</span>`}
                    <span className="dg-title">${title}</span>
                    ${sub.map((t, k) => html`<span key=${k} className="dg-sub">${t}</span>`)}
                  </div>`;
              })}
              ${edges.map((e, i) => {
                if (!e.label || e.hideLabel) return null;
                const [x, y, w] = e.labelAt ?? middle(paths[i]);
                return html`
                  <div key=${i} data-label=${i} className=${`dg-label${spec.numbered && !e.weak ? ' numbered' : ''}${e.weak ? ' weak' : ''}${e.labelSide ? ' side-' + e.labelSide : ''}${e.pill ? ' key' : ''}${state(litEdges.has(i))}${e.jump ? ' jump' : ''}`} style=${{ left: x, top: y, maxWidth: w ?? 160 }}
                    ...${over({ edge: i })} ...${clickable(e.jump)}>
                    ${labelBody(e, spec.numbered)}
                  </div>`;
              })}
            </div>
          </div>
        </div>
        ${spec.legend && html`
          <div className="dg-legend">
            ${spec.legend.map(item => html`<span key=${item.text}>${item.plain ? null : item.icon ? html`<${Icon} name=${item.icon} size=${16} />` : html`<i className="dg-swatch"></i>`}${item.text}</span>`)}
          </div>`}
        ${spec.caption && html`<figcaption className="dg-caption">${spec.caption}</figcaption>`}
      </div>`;
  }

  // ---------------------------------------------------------------- ERD (테이블 카드 + crow's foot)
  const HEAD = 40, ROW = 28;
  const KINDS = { one: '정확히 1', zeroOne: '0 또는 1', zeroMany: '0개 이상', oneMany: '1개 이상' };
  const cardHeight = t => HEAD + t.columns.length * ROW + 2;
  const rowY = (t, i) => t.y + 1 + HEAD + i * ROW + ROW / 2;
  const pkRow = t => t.columns.findIndex(c => c[3] === 'PK');
  const fkRow = (t, name) => t.columns.findIndex(c => c[0] === name);

  function erdPath(r, from, to, width) {
    if (r.fromSide === 'bottom') {
      const points = [[r.fromX, from.y + cardHeight(from)], [r.fromX, r.midY], [r.toX, r.midY], [r.toX, to.y]];
      return r.fromX === r.toX ? [points[0], points[3]] : points;
    }
    const edgeX = (t, side) => side === 'left' ? t.x : t.x + width;
    const a = [edgeX(from, r.fromSide), rowY(from, pkRow(from))], b = [edgeX(to, r.toSide), rowY(to, fkRow(to, r.fk))];
    return [a, [r.lane, a[1]], [r.lane, b[1]], b];
  }

  // 선 끝(카드 테두리 위 점)에서 next 방향으로 카디널리티 기호를 그린다
  function crow(kind, end, next) {
    const dx = Math.sign(next[0] - end[0]), dy = Math.sign(next[1] - end[1]);
    const at = (d, side = 0) => [end[0] + dx * d - dy * side, end[1] + dy * d + dx * side];
    const seg = (p, q) => `M${p.join(',')} L${q.join(',')}`;
    const bar = d => seg(at(d, 6), at(d, -6));
    const foot = seg(at(12), at(0, 7)) + seg(at(12), at(0, -7));
    const d = kind === 'one' ? bar(7) + bar(12) : kind === 'zeroOne' ? bar(7) : kind === 'zeroMany' ? foot : foot + bar(16);
    const ring = kind === 'zeroOne' ? at(16) : kind === 'zeroMany' ? at(17) : null;
    return html`<g><path d=${d} />${ring && html`<circle cx=${ring[0]} cy=${ring[1]} r="4" />`}</g>`;
  }

  function ErdCanvas({ spec, scale }) {
    const [active, setActive] = useState(null); // {table} 또는 {rel}
    const width = spec.cardWidth;
    const tables = Object.fromEntries(spec.tables.map(t => [t.id, t]));
    const paths = spec.relations.map(r => erdPath(r, tables[r.from], tables[r.to], width));
    const lit = new Set(), rows = new Set(), cards = new Set();
    if (active) {
      spec.relations.forEach((r, i) => {
        if (i !== active.rel && r.from !== active.table && r.to !== active.table) return;
        lit.add(i); cards.add(r.from); cards.add(r.to);
        rows.add(r.from + '.' + tables[r.from].columns[pkRow(tables[r.from])][0]);
        rows.add(r.to + '.' + r.fk);
      });
      if (active.table) cards.add(active.table);
    }
    const state = on => !active || !lit.size ? '' : on ? ' on' : ' dim';
    const over = value => ({ onMouseEnter: () => setActive(value), onMouseLeave: () => setActive(null), onFocus: () => setActive(value), onBlur: () => setActive(null) });
    // 강조한 선이 위에 오도록 마지막에 그린다
    const order = spec.relations.map((_, i) => i).sort((a, b) => lit.has(a) - lit.has(b));

    return html`
      <div className="dg-sizer" style=${{ width: spec.width * scale, height: spec.height * scale }}>
        <div className="dg-canvas erd" style=${{ width: spec.width, height: spec.height, transform: `scale(${scale})` }}>
          <svg className="dg-lines" width=${spec.width} height=${spec.height} aria-hidden="true">
            ${order.map(i => {
              const r = spec.relations[i], p = paths[i];
              return html`
                <g key=${i} data-rel=${i} className=${'erd-rel' + state(lit.has(i))}>
                  <path className="erd-line" d=${'M' + p.map(x => x.join(',')).join(' L')} />
                  ${crow(r.fromCard, p[0], p[1])}${crow(r.toCard, p[p.length - 1], p[p.length - 2])}
                </g>`;
            })}
          </svg>
          ${spec.tables.map(t => html`
            <div key=${t.id} data-id=${t.id} tabIndex="0" className=${'erd-table' + state(cards.has(t.id))}
              style=${{ left: t.x, top: t.y, width, height: cardHeight(t) }} ...${over({ table: t.id })}>
              <div className="erd-head"><b>${t.id}</b><span>${t.ko}</span></div>
              ${t.columns.map(([name, type, comment, key]) => html`
                <div key=${name} className=${'erd-row' + (rows.has(t.id + '.' + name) ? ' lit' : '')}>
                  <span className=${'erd-key ' + key}>${key}</span>
                  <span className="erd-name">${name}</span>
                  <span className="erd-comment">${comment}</span>
                  <span className="erd-type">${type}</span>
                </div>`)}
            </div>`)}
          ${spec.relations.map((r, i) => {
            const [x, y, align] = r.labelAt;
            return html`
              <div key=${i} data-label=${i} tabIndex="0" className=${`erd-label ${align}${state(lit.has(i))}`} style=${{ left: x, top: y }}
                title=${`${r.from} (${KINDS[r.fromCard]}) · ${r.to} (${KINDS[r.toCard]}) · ${r.to}.${r.fk}`} ...${over({ rel: i })}>${r.label}</div>`;
          })}
        </div>
      </div>`;
  }

  const Notation = ({ kind }) => html`
    <svg className="erd-mark" width="30" height="16" aria-hidden="true"><path className="erd-line" d="M0,8 L30,8" />${crow(kind, [30, 8], [0, 8])}</svg>`;

  // ---------------------------------------------------------------- 클래스 다이어그램 (카드 + UML 관계)
  const UML = { head: 34, stereo: 50, line: 20, pad: 6, ch: 7.65 };
  const UML_KINDS = { extends: '상속', implements: '구현', depends: '의존', composes: '합성' };
  const STEREO = { interface: '«interface»', abstract: '«abstract»' };

  // 긴 시그니처는 괄호·쉼표·반환 타입 앞에서 줄을 바꾼다. 줄을 이어 붙이면 원문과 같다
  function wrapMember(text, width) {
    const n = Math.floor((width - 24) / UML.ch);
    if (text.length <= n) return [text];
    const parts = text.split(/(?<=\()|(?<=, )|(?<=\) )/).flatMap(p => p.length > n - 2 ? p.split(/(?<= )/) : [p]);
    const rows = [];
    let row = '';
    for (const p of parts) {
      if (row && (row + p).trimEnd().length > (rows.length ? n - 2 : n)) { rows.push(row); row = p; } else row += p;
    }
    rows.push(row);
    return rows;
  }

  function umlBox(c) {
    const sections = [c.members.filter(m => !m.includes('(')), c.members.filter(m => m.includes('('))]
      .filter(s => s.length).map(s => s.map(m => wrapMember(m, c.w)));
    const head = c.stereotype ? UML.stereo : UML.head;
    const h = head + sections.reduce((sum, s) => sum + s.flat().length * UML.line + 2 * UML.pad + 1, 0) + 2;
    return { x: c.x, y: c.y, w: c.w, h, head, sections };
  }

  function umlPath(r, a, b) {
    const point = (box, [side, off]) => side === 'top' ? [box.x + off, box.y] : side === 'bottom' ? [box.x + off, box.y + box.h]
      : side === 'left' ? [box.x, box.y + off] : [box.x + box.w, box.y + off];
    const s = point(a, r.a), e = point(b, r.b), ref = { sx: s[0], sy: s[1], ex: e[0], ey: e[1] };
    return [s, ...(r.via ?? []).map(p => p.map(v => ref[v] ?? v)), e];
  }

  // 선 끝(end)에서 next 방향으로 UML 기호를 그린다
  function umlMark(kind, end, next) {
    const dx = Math.sign(next[0] - end[0]), dy = Math.sign(next[1] - end[1]);
    const at = (d, side = 0) => [end[0] + dx * d - dy * side, end[1] + dy * d + dx * side].join(',');
    if (kind === 'depends') return html`<path className="uml-arrow" d=${`M${at(10, 5)} L${at(0)} L${at(10, -5)}`} />`;
    if (kind === 'composes') return html`<polygon className="uml-diamond" points=${[at(0), at(9, 5.5), at(18), at(9, -5.5)].join(' ')} />`;
    return html`<polygon className="uml-triangle" points=${[at(0), at(13, 7.5), at(13, -7.5)].join(' ')} />`;
  }
  // 합성 표시는 소유자(from) 끝에, 나머지는 대상(to) 끝에
  const umlEnd = (kind, p) => kind === 'composes' ? umlMark(kind, p[0], p[1]) : umlMark(kind, p[p.length - 1], p[p.length - 2]);

  function MemberRows({ rows }) {
    return rows.map((lines, k) => {
      const name = lines[0].match(/^([+\-#~])([^(:]*)(.*)$/);
      return lines.map((text, i) => html`
        <div key=${k + '-' + i} className=${'uml-line' + (i ? ' more' : '')}>${i === 0 && name
          ? html`<i>${name[1]}</i><b>${name[2]}</b>${name[3]}` : text}</div>`);
    });
  }

  function ClassCanvas({ spec, scale }) {
    const [active, setActive] = useState(null); // {id} 또는 {rel}
    const boxes = Object.fromEntries(spec.classes.map(c => [c.id, umlBox(c)]));
    const paths = spec.relations.map(r => umlPath(r, boxes[r.from], boxes[r.to]));
    const lit = new Set(), cards = new Set();
    if (active) {
      spec.relations.forEach((r, i) => {
        if (i !== active.rel && r.from !== active.id && r.to !== active.id) return;
        lit.add(i); cards.add(r.from); cards.add(r.to);
      });
      if (active.id) cards.add(active.id);
    }
    const state = on => !active || !lit.size ? '' : on ? ' on' : ' dim';
    const over = value => ({ onMouseEnter: () => setActive(value), onMouseLeave: () => setActive(null), onFocus: () => setActive(value), onBlur: () => setActive(null) });
    const order = spec.relations.map((_, i) => i).sort((a, b) => lit.has(a) - lit.has(b));
    const line = p => 'M' + p.map(x => x.join(',')).join(' L');

    return html`
      <div className="dg-sizer" style=${{ width: spec.width * scale, height: spec.height * scale }}>
        <div className="dg-canvas uml" style=${{ width: spec.width, height: spec.height, transform: `scale(${scale})` }}>
          <svg className="dg-lines" width=${spec.width} height=${spec.height} aria-hidden="true">
            ${order.map(i => {
              const r = spec.relations[i];
              return html`
                <g key=${i} data-rel=${i} className=${`uml-rel ${r.type}${state(lit.has(i))}`}>
                  <path className="uml-link" d=${line(paths[i])} />
                  <path className="uml-hit" d=${line(paths[i])} ...${over({ rel: i })}><title>${`${r.from} · ${UML_KINDS[r.type]} · ${r.to}`}</title></path>
                </g>`;
            })}
            ${order.map(i => html`<g key=${'m' + i} className=${`uml-rel ${spec.relations[i].type}${state(lit.has(i))}`}>${umlEnd(spec.relations[i].type, paths[i])}</g>`)}
            ${(spec.dots ?? []).map(([x, y], i) => html`<circle key=${'d' + i} className="uml-dot" cx=${x} cy=${y} r="3.5" />`)}
          </svg>
          ${spec.classes.map(c => {
            const box = boxes[c.id];
            return html`
              <div key=${c.id} data-id=${c.id} tabIndex="0" ...${over({ id: c.id })}
                className=${`uml-card ${c.stereotype === 'abstract' ? 'abstract' : c.stereotype === '추가 예시' ? 'example' : ''}${state(cards.has(c.id))}`}
                style=${{ left: box.x, top: box.y, width: box.w, height: box.h }}>
                <div className="uml-head" style=${{ height: box.head }}>
                  ${c.stereotype && html`<span>${STEREO[c.stereotype] ?? `«${c.stereotype}»`}</span>`}<b>${c.id}</b>
                </div>
                ${box.sections.map((rows, k) => html`<div key=${k} className="uml-section"><${MemberRows} rows=${rows} /></div>`)}
              </div>`;
          })}
        </div>
      </div>`;
  }

  const umlLegend = () => Object.entries(UML_KINDS).map(([kind, text]) => html`
    <span key=${kind}>
      <svg className="uml-mark" width="42" height="16" aria-hidden="true">
        <g className=${'uml-rel ' + kind}><path className="uml-link" d="M0,8 L42,8" />${umlEnd(kind, [[0, 8], [42, 8]])}</g>
      </svg>${text}
    </span>`);

  const erdLegend = () => html`
    ${Object.entries(KINDS).map(([kind, text]) => html`<span key=${kind}><${Notation} kind=${kind} />${text}</span>`)}
    <span><b className="erd-key PK">PK</b>기본 키</span>
    <span><b className="erd-key FK">FK</b>외래 키</span>`;

  // 카드형 그림 공통 틀: 범례, 크게 보기, 가로 스크롤
  const BOARDS = {
    erd: { Canvas: ErdCanvas, legend: erdLegend, hint: '옆으로 밀면 오른쪽 테이블이 보여요', name: 'ERD 크게 보기' },
    class: { Canvas: ClassCanvas, legend: umlLegend, hint: '옆으로 밀면 오른쪽 클래스가 보여요', name: '클래스 다이어그램 크게 보기' },
  };

  function Board({ spec }) {
    const { Canvas, legend, hint, name } = BOARDS[spec.type];
    const [scale, setScale] = useState(1);
    const [overflow, setOverflow] = useState(false);
    const [zoom, setZoom] = useState(null); // 크게 보기 배율. null 이면 닫힘
    const wrap = useRef(null), dialog = useRef(null);

    useLayoutEffect(() => {
      const fit = () => {
        const room = wrap.current.clientWidth, next = Math.max(spec.minScale, Math.min(1, room / spec.width));
        setScale(next);
        setOverflow(spec.width * next > room + 1);
      };
      fit();
      const observer = new ResizeObserver(fit);
      observer.observe(wrap.current);
      return () => observer.disconnect();
    }, []);
    useLayoutEffect(() => {
      if (zoom !== null && !dialog.current.open) dialog.current.showModal();
    }, [zoom]);
    const close = () => dialog.current.close();

    return html`
      <div className="dg">
        <div className="erd-bar">
          <div className="erd-legend">${legend()}</div>
          <button type="button" className="soft" onClick=${() => setZoom(1)}>크게 보기</button>
        </div>
        ${overflow && html`<div className="erd-hint">${hint}</div>`}
        <div className="dg-scroll" ref=${wrap}><${Canvas} spec=${spec} scale=${scale} /></div>
        ${spec.caption && html`<figcaption className="dg-caption">${spec.caption}</figcaption>`}
        <dialog ref=${dialog} className="erd-zoom" aria-label=${name} onClose=${() => setZoom(null)}
          onClick=${e => { if (e.target === dialog.current) close(); }}>
          ${zoom !== null && html`
            <div className="bar">
              <button type="button" className="soft" onClick=${() => setZoom(zoom / 1.2)}>− 축소</button>
              <button type="button" className="soft" onClick=${() => setZoom(zoom * 1.2)}>+ 확대</button>
              <button type="button" className="soft" onClick=${close}>닫기</button>
            </div>
            <div className="stage"><${Canvas} spec=${spec} scale=${zoom} /></div>`}
        </dialog>
      </div>`;
  }

  let drawn = 0;
  figures.forEach((figure, i) => {
    const canvas = figure.querySelector('.canvas');
    canvas.textContent = '';
    canvas.classList.add('react');
    const spec = window.DIAGRAMS[figure.dataset.diagram];
    ReactDOM.flushSync(() => ReactDOM.createRoot(canvas).render(BOARDS[spec.type] ? html`<${Board} spec=${spec} />` : html`<${Diagram} spec=${spec} uid=${'dg' + i} />`));
    drawn++;
  });
  document.body.dataset.diagrams = drawn;
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  dispatchEvent(new Event('resize'));
})();
