"""Build standalone HTML for docs/report.pdf; print with a browser at A4/100%."""
from pathlib import Path
import base64
import html
import re

ROOT = Path(__file__).resolve().parents[2]
FONT = base64.b64encode((ROOT / 'frontend/src/assets/fonts/PretendardVariable.woff2').read_bytes()).decode()


def inline(value):
    value = html.escape(value)
    value = re.sub(r'`([^`]+)`', r'<code>\1</code>', value)
    value = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', value)
    value = re.sub(r'\[([^]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', value)
    return value


def box(x, y, title, lines, width=188):
    height = 42 + len(lines) * 20
    return f'<rect x="{x}" y="{y}" width="{width}" height="{height}" rx="5" fill="#f6f8fa" stroke="#789"/><text x="{x+10}" y="{y+24}" font-weight="700">{title}</text>' + ''.join(f'<text x="{x+10}" y="{y+47+i*20}" font-size="12">{html.escape(line)}</text>' for i,line in enumerate(lines))


def erd():
    nodes = box(250, 12, 'Auth User', ['uid (PK)'])
    nodes += box(12, 130, 'USER_PROFILE', ['uid (PK/FK)', 'displayName, interests'])
    nodes += box(250, 130, 'TRIP', ['id (PK), uid (FK)', 'title, dayPlaceIds'])
    nodes += box(488, 130, 'MATE_POST', ['id (PK), ownerId (FK)', 'status, endDate'])
    nodes += box(12, 290, 'CREATE_REQUEST', ['requestId (PK), uid (FK)', 'kind, fingerprint'])
    nodes += box(250, 290, 'TRIP_DAY', ['tripId (FK), index (PK)', 'visits, placeIds'])
    nodes += box(488, 290, 'PRIVATE_CONTACT', ['postId (PK/FK)', 'email'])
    links = '<path d="M344 74 V105 H106 V130 M344 105 V130 M344 105 H582 V130 M106 214 V290 M344 214 V290 M582 214 V290" fill="none" stroke="#789"/>'
    labels = '<text x="113" y="124">1 : 0..1</text><text x="350" y="124">1 : N</text><text x="590" y="124">1 : N</text><text x="110" y="258">User 1 : N</text><text x="350" y="258">1 : 1..7</text><text x="590" y="258">1 : 1</text>'
    # Request ownership is a separate edge, not a foreign key to USER_PROFILE.
    links += '<path d="M250 40 H2 V278 H106 V290" fill="none" stroke="#789" stroke-dasharray="4"/>'
    links = links.replace(' M106 214 V290', '')
    return '<svg viewBox="0 0 690 390" role="img" aria-label="Firestore 논리 ERD">'+links+nodes+labels+'</svg><p class="caption">그림 1. 문서 DB의 논리 관계. TRAVEL_CHOICE는 사용자 1:N 관계이며 본문 경로에 별도 기록했다.</p>'


def state():
    return '''<svg viewBox="0 0 690 270" role="img" aria-label="모집 상태전이도">
    <defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8" fill="#456"/></marker></defs>
    <g fill="none" stroke="#456" marker-end="url(#arrow)"><path d="M25 70H80"/><path d="M245 55H445"/><path d="M445 90H245"/><path d="M165 115V195H260"/><path d="M525 115V195H430"/><path d="M430 225H610V130"/></g>
    <g fill="#f6f8fa" stroke="#789"><rect x="80" y="25" width="165" height="90" rx="8"/><rect x="445" y="25" width="165" height="90" rx="8"/><rect x="260" y="170" width="170" height="85" rx="8"/></g>
    <g text-anchor="middle"><text x="162" y="65" font-weight="700">모집 중 (open)</text><text x="162" y="90" font-size="12">작성자 수정·마감</text><text x="527" y="65" font-weight="700">마감 (closed)</text><text x="527" y="90" font-size="12">재모집 후 수정</text><text x="345" y="50" font-size="12">작성자 마감 →</text><text x="345" y="88" font-size="12">← 종료 전 재모집</text><text x="345" y="202" font-weight="700">기간 종료 (계산)</text><text x="345" y="228" font-size="12">변경 금지·본인 삭제 허용</text><text x="178" y="152" font-size="12">한국 시간 종료일 경과</text><text x="542" y="152" font-size="12">종료일 경과</text></g></svg>
    <p class="caption">그림 2. 모든 상태에서 작성자는 삭제 가능하다. 삭제한 리소스는 이전 등록 요청으로 복원되지 않는다.</p>'''.replace('<path d="M430 225H610V130"/>','')


def render(source):
    lines = source.splitlines()
    out, index = [], 0
    while index < len(lines):
        line = lines[index]
        if not line.strip(): index += 1; continue
        if line.startswith('```'):
            language = line[3:]; code = []; index += 1
            while index < len(lines) and not lines[index].startswith('```'):
                code.append(lines[index]); index += 1
            out.append((erd() if 'erDiagram' in '\n'.join(code) else state()) if language == 'mermaid' else '<pre>'+html.escape('\n'.join(code))+'</pre>')
        elif line.startswith('|'):
            rows = []
            while index < len(lines) and lines[index].startswith('|'):
                cells = [c.strip() for c in lines[index].strip('|').split('|')]
                if not all(re.fullmatch(r'[-: ]+', c) for c in cells): rows.append(cells)
                index += 1
            out.append('<table>'+''.join('<tr>'+''.join(f'<{"th" if n == 0 else "td"}>{inline(c)}</{"th" if n == 0 else "td"}>' for c in row)+'</tr>' for n,row in enumerate(rows))+'</table>')
            continue
        elif line.startswith('# '): out.append('<h1>'+inline(line[2:])+'</h1>')
        elif line.startswith('## '): out.append('<h2>'+inline(line[3:])+'</h2>')
        elif line.startswith('### '): out.append('<h3>'+inline(line[4:])+'</h3>')
        elif line.startswith('- '): out.append('<p class="item">• '+inline(line[2:])+'</p>')
        else: out.append('<p>'+inline(line)+'</p>')
        index += 1
    return ''.join(out)


def main():
    source = (ROOT / 'docs/report.md').read_text(encoding='utf-8')
    pages = source.split('\n---\n')
    css = f'''@font-face{{font-family:Report;src:url(data:font/woff2;base64,{FONT})}}*{{box-sizing:border-box}}@page{{size:A4;margin:0}}body{{margin:0;background:#ddd;color:#17212b;font:11pt/1.6 Report,sans-serif}}.sheet{{width:210mm;height:297mm;padding:18mm 16mm 17mm;background:white;position:relative;break-after:page;overflow:hidden}}.sheet:last-child{{break-after:auto}}header{{font-size:9pt;color:#607080;border-bottom:1px solid #ccd4db;padding-bottom:9px;margin-bottom:18px}}h1{{font-size:25pt;line-height:1.25;margin:12px 0 24px}}h2{{font-size:18pt;line-height:1.3;margin:10px 0 18px}}h3{{font-size:12pt;margin:14px 0 4px}}p{{margin:9px 0;overflow-wrap:anywhere}}table{{border-collapse:collapse;width:100%;font-size:9pt;line-height:1.5;table-layout:fixed;margin:14px 0}}td,th{{border:1px solid #cbd3db;padding:7px;vertical-align:top;overflow-wrap:anywhere}}th{{background:#eaf0f4;text-align:left}}code{{font:8.5pt Consolas,monospace;color:#284b63}}pre{{white-space:pre-wrap;background:#f5f7f9;padding:12px;font-size:9pt}}svg{{width:100%;max-height:107mm;display:block;margin:12px 0;font-family:Report,sans-serif;font-size:14px}}.caption{{font-size:9pt;color:#536475}}footer{{position:absolute;bottom:10mm;left:16mm;right:16mm;border-top:1px solid #cbd3db;padding-top:6px;font-size:9pt;color:#607080;display:flex;justify-content:space-between}}.item{{padding-left:7px;font-size:10pt}}@media screen{{.sheet{{margin:18px auto;box-shadow:0 2px 10px #aaa}}}}@media print{{body{{background:white}}}}'''
    body = ''.join(f'<section class="sheet"><header>TripPups | 웹서비스설계 한국어 분반 | 2026-12-18</header><main>{render(page)}</main><footer><span>송세화 · 202346113 · 구현·검증 보고서 검토본</span><span>{i+1} / {len(pages)}</span></footer></section>' for i,page in enumerate(pages))
    target=ROOT/'output/pdf/TripPups_Webservice_Design_Report.html'
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_text('<!doctype html><html lang="ko"><meta charset="utf-8"><title>TripPups 웹서비스설계 보고서</title><style>'+css+'</style>'+body+'</html>',encoding='utf-8')
    print(f'{target} ({len(pages)} pages). Print to docs/report.pdf after checking page overflow.')


if __name__ == '__main__': main()
