# Term Project 최종 보고서

> 이 폴더의 기존 `build_report.py`, `report-meta.json`, 아래 19쪽 보고서 설명은 초급프로젝트 제출 기록입니다. 웹서비스설계는 `docs/report.md`, `docs/report.pdf`, `build_webservice_report.py`를 사용합니다. 이전 SHA·영상·배포 검증 결과를 이번 변경의 완료 근거로 사용하지 않습니다.

제출용 산출물은 `output/pdf/TripPups_Term_Project_Report_Final.pdf`와 같은 이름의 독립 HTML이다. 현재 19쪽이며 로고·글꼴·화면 이미지를 HTML 안에 포함한다. 기존 Draft 파일은 이전 초안이므로 제출에는 Final 파일을 사용한다.

## 수정할 제출 정보

`report-meta.json`에 송세화·202346113·개인 프로젝트, JCloud 주소, 사용자 제공 Drive 영상 링크, 제출 소스 SHA `df4a47947617d9cd7b703b66804988253e0cc702`와 해당 CI 링크를 반영했다. 보고서 문서 정리와 제출 기준 앱 소스 버전은 구분한다. 영상의 실제 공유 권한과 길이는 업로드본에서 확인한다.

프로젝트 루트에서 아래 명령으로 HTML을 다시 생성한다.

```powershell
python docs/report/build_report.py
```

생성된 HTML을 브라우저에서 열고 인쇄한다. 용지는 A4, 배율 100%, 여백 없음, 브라우저 머리글·바닥글 끔, 배경 그래픽 켬으로 PDF 저장한다. 본문과 페이지 번호의 겹침을 확인한다. 생성기는 핵심 코드를 `submission_sha`의 Git 소스에서 읽고 같은 SHA의 파일·줄 번호로 연결한다.

## 증거의 범위

- 프런트 25개·백엔드 10개 및 제품 빌드는 이번 작성 중 실행했다.
- Firebase 에뮬레이터 23개는 기존 검증 기록이며 작성 중 새로 실행한 결과와 구분했다.
- 제공된 실제 JCloud 영상에서 Google 로그인, 관심 목록, 모집글 수정과 비로그인 보호 경로를 확인했다. 운영 일정 전체 CRUD·재로그인 유지·운영 A/B 직접 요청은 영상만으로 검증했다고 주장하지 않는다.
- TourAPI는 실제 6개 카테고리 30건·상세 조회와 앱 프록시의 HTTP 200을 확인했다.
- 송세화(202346113)의 개인 프로젝트이며 제출용 JCloud 주소는 `http://s.jedutools.io:23133/mates`로 반영했다.
- JCloud 실제 배포·외부 HTTP·공공데이터 조회·지도 표시·서버 자격 증명은 확인했다. df4a479의 GitHub Actions는 frontend·backend·firebase·deployment 4개 job이 모두 성공했다. CI와 실제 서버 배포는 구분한다.
- 추가한 16쪽은 시연 장면과 준비·동작·예상·실제 결과 및 권한 검증 범위를 정리한다. 패턴 목록·구조도는 기존처럼 6쪽이다.
- 원본 영상은 3분 8.07초다. `output/video/TripPups_Demo_202346113_3min.mp4`는 모든 장면·음성을 유지한 1.06배속, 2분 57.47초·약 10MB 사본이다. 영상은 Git에서 제외하고 외부 공유 링크로 제출한다.
- 화면 사진은 로컬 실제 화면을 screen 미디어 PDF로 렌더링해 얻었다. 출력 시 생기는 화면 밖 본문 이동 링크의 인쇄 잔상은 캡처 페이지의 DOM에서만 숨겼다. 제품 코드의 접근성 링크는 유지한다.
