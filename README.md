# TripPups - 웹서비스설계

국내 여행지 탐색·개인 일정 관리·여행 메이트 모집 서비스입니다. 핵심 업무 흐름은 **로그인 → 모집글 등록 → 본인 글 수정 → 마감 → 재모집 또는 삭제**입니다. 서버는 작성자·모집 상태·여행 기간에 따라 변경과 연락처 조회를 제한합니다.

- 저장소: https://github.com/sehwa-song/trippups-webservice-design
- 보존 중인 이전 과목 주소: http://s.jedutools.io:23133/mates
- 웹서비스설계 제출 주소: **http://s.jedutools.io:53133/mates**. 별도 컨테이너·Firebase로 분리 배포하고 외부 로그인·모집글 CRUD·상태전이·A/B 권한·지도를 확인했습니다.
- [분리 배포 기록·실행 명령·남은 작업](docs/deployment/webservice.md)
- [ERD·상태전이·업무 규칙·테스트](docs/webservice-design.md) / [이번 과목 보고서](docs/report.md) / [보고서 PDF](docs/report.pdf)
- 이전 과목의 `output/pdf/TripPups_Term_Project_Report_Final.pdf`는 이번 제출용 보고서가 아닙니다.

## 구성과 설치

React 19·TypeScript·Vite / FastAPI·Python / Firebase Authentication·Cloud Firestore / Nginx·Docker Compose를 사용합니다. 화면·FastAPI는 JCloud에서 실행하고 인증·DB는 Firebase를 사용합니다. CRUD는 Firebase SDK → Firestore 서버 Rules 경로이며, FastAPI는 인증 토큰·추천·공공데이터 API를 처리합니다.

필요 환경: Node.js 24.12 이상, Python 3.13, Emulator에는 Java 21 이상. 배포에는 Docker Engine·Compose가 필요합니다. 프로젝트 루트에서 설치합니다.

```powershell
npm.cmd --prefix frontend ci
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
```

환경 예제 [frontend](frontend/.env.example), [backend](backend/.env.example), [배포](.env.deploy.example)를 복사해 각각 `.env.local`, `.env`, `.env.deploy`를 준비합니다. Firebase 프로젝트 ID는 양쪽에서 같아야 합니다. 관광지에는 승인된 `TOUR_API_SERVICE_KEY`, 축제에는 `DATA_GO_KR_SERVICE_KEY`, 지도에는 Maps JavaScript API 키와 Map ID가 필요합니다. 비밀키·서비스 계정·운영 테스트 계정 비밀번호는 Git에 넣지 않습니다.

일반 개발은 별도 터미널에서 실행합니다.

```powershell
cd frontend
npm.cmd run dev
```

```powershell
cd backend
.venv/Scripts/python.exe -m uvicorn app.main:app --reload
```

화면 `http://localhost:5173`, API 헬스 `http://127.0.0.1:8000/health`. Firebase·지도에는 실제 배포 도메인도 등록합니다.

## DB 준비·예시 데이터·로컬 시연

운영은 Firebase 콘솔에서 Cloud Firestore 기본 DB를 만들고 Authentication의 이메일/비밀번호·Google 로그인 및 승인 도메인을 설정합니다. [Firebase 구성](firebase/README.md)을 참고하세요. SQL 초기화 대신 최초 로그인·등록이 문서를 생성합니다. 운영 DB 전체를 지우는 명령은 제공하지 않습니다.

로컬 재현은 운영과 분리된 고정 `demo-trippups` 프로젝트를 사용합니다. 아래 세 터미널을 실행합니다.

```powershell
# 터미널 1: 로컬 인증·DB
cd frontend
npm.cmd run emulators
```

```powershell
# 터미널 2: 예시 계정·데이터 생성 후 화면 실행
cd frontend
npm.cmd run seed:demo
npm.cmd run dev:emulator
```

```powershell
# 터미널 3: 고정 여행지를 제공하는 로컬 검증 API
cd backend
.venv/Scripts/python.exe -m tests.serve_demo
```

접속: `http://127.0.0.1:5174/mates`. **로컬 전용** A/B 계정은 `demo-a@example.test`, `demo-b@example.test`, 비밀번호는 둘 다 `TripPups-demo-1234!`입니다. A는 모집 중, B는 마감한 글을 가지며 각각 여행 일정이 있습니다. 이 계정은 실제 JCloud에서는 사용할 수 없습니다. 운영 채점용 A/B 계정은 배포 사이트에서 따로 만들고 LMS에만 적습니다.

`seed:demo`는 고정된 demo 프로젝트·로컬 호스트만 허용하며 같은 요청을 다시 실행해도 중복 생성하지 않습니다. 예시를 수정·삭제한 뒤 완전 초기화하려면 Emulator를 재시작합니다. Emulator 종료 시 데이터는 유지되지 않습니다. 자동화 테스트는 로컬 DB를 비우므로 수동 시연과 동시에 실행하지 않습니다.

## 테스트

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run test:firebase
```

```powershell
cd backend
.venv/Scripts/python.exe -m unittest discover -s tests -v
```

Firebase 명령은 로컬 Auth·Firestore Emulator를 시작하고 종료합니다. 정상 CRUD, A/B·비로그인 권한, 마감·만료 상태, 동시·반복 등록, 오래된 수정, 실패한 배치의 원본 유지, 요청 기록 불변성·삭제 일관성을 검사합니다. 결과와 수동 시연 순서는 [검증 문서](docs/webservice-design.md)에 기록합니다. GitHub Actions는 테스트·컨테이너 검사이며 JCloud 자동 배포가 아닙니다.

## 이번 변경 배포

사용자가 이전 과목 서비스 보존을 선택했습니다. **기존 trippups에 덮어쓰지 않고** 새 폴더 `/home/ubuntu/trippups-webservice`, Compose 프로젝트 `trippups-webservice`, Firebase 프로젝트 `trippups-webservice-202346113`에 배포합니다. [상세 분리 배포 기록](docs/deployment/webservice.md)을 우선합니다.

1. 테스트 통과 후 루트에서 `python deploy/package_release.py`로 소스 패키지를 만듭니다.
2. **새 서비스 폴더**의 릴리스에 새 Firebase 환경·서비스 계정을 준비하고 `deploy/.env.webservice.example`을 `.env.deploy`로 복사합니다.
3. `firebase`에서 `firebase deploy --only firestore:rules --project trippups-webservice-202346113`로 새 프로젝트에만 Rules를 적용합니다.
4. 새 릴리스에서 `python3 deploy/check_env.py --profile webservice`, `sudo bash deploy/up_webservice.sh`로 빌드·실행합니다. 기존 80 포트 대신 8080을 사용합니다.
5. JCloud에 할당된 외부 53133 → VM 8080 연결을 사용합니다. `python3 deploy/smoke.py http://s.jedutools.io:53133`으로 검사하고 새 주소에서 A/B 업무 흐름을 확인합니다. 기존 23133은 이전 과목 서비스입니다.

롤백 시 웹 이미지와 Rules를 함께 이전 버전으로 복원합니다. [서버 구성·이전 배포 기록](docs/deployment/jcloud.md)을 참고하세요. Git push만으로 운영에 반영되지 않습니다.

## 제출

ERD·상태전이·API·재사용 범위·검증 결과는 [보고서](docs/report.md)에 정리합니다. 최종 코드를 커밋·push한 SHA, 운영 A/B 계정·시연 데이터, 1~3분 영상, 보고서 PDF를 준비합니다. 안내문 마감은 **2026-12-18 23:59 한국 시간**입니다. 운영 재검증·새 영상·최종 SHA·LMS 제출 여부는 별도 확정이 필요합니다.

보고서 수정 후 `python docs/report/build_webservice_report.py`로 독립 HTML을 다시 생성하고 A4·배율 100%·여백 없음·배경 그래픽 켬·브라우저 머리글/바닥글 끔으로 인쇄해 `docs/report.pdf`를 갱신합니다. 운영 배포·최종 SHA·새 영상 정보 확정 후 검토본 표시와 검증 범위를 실제 결과에 맞춰 수정합니다.
