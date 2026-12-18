# JCloud 배포

> 사용자가 이전 과목 서비스 보존을 선택해 웹서비스설계는 별도로 배포했습니다. 새 공개 주소는 `http://s.jedutools.io:53133`이며 VM 8080에 연결됩니다. 외부 로그인·모집글 CRUD·상태전이·A/B 권한·지도를 확인했습니다. **현재 배포·운영 명령은 [분리 배포 기록](./webservice.md)을 우선**하고, 아래 기존 trippups·80·23133·Firebase trippups 기록은 보존 대상 이전 서비스로 구분합니다.

## 2026-12-18 웹서비스설계 변경: 운영 미반영

배포 대상 구현 커밋은 `0951f62ca558de9bc976c0e2e4c6f1443d383b51`이다. [해당 GitHub Actions](https://github.com/sehwa-song/trippups-webservice-design/actions/runs/50258758273)는 4개 job 모두 성공했으며 deployment job은 GitHub 러너에서 Docker 빌드·기동·스모크 검사만 수행한다. SSH 접속이나 JCloud 자동 배포 단계는 없다.

기존 주소를 갱신하면 이전 과목의 서비스도 새 버전으로 바뀐다. 이전 제출본을 보존해야 한다면 별도 폴더·Compose 프로젝트명(`docker compose -p ...`)·내부 포트와 JCloud 외부 포트 연결을 준비하고 Firebase 프로젝트도 분리한다. 기존 `up.sh`는 기본 Compose 프로젝트 `trippups`를 사용하므로 별도 배포 폴더에서 그대로 실행해 기존 서비스를 교체하지 않도록 구성해야 한다. 같은 Firebase 프로젝트에 새 Rules만 적용하면 기존 앱의 요청 기록 없는 신규 등록이 거절되므로 웹 포트 분리만으로는 독립 배포가 되지 않는다.

이번 로컬 수정은 신규 등록 요청 기록, 모집 상태 검사, 일정 자식 문서 삭제 검사를 추가합니다. 아래 12월 15일 성공 기록을 이번 코드의 배포 완료로 해석하지 않습니다. 새 Rules와 새 웹 빌드를 점검 시간에 함께 반영하고 운영 A/B 계정으로 다시 확인해야 합니다. 구체적 순서는 루트 README의 이번 변경 배포 절을 따릅니다. 기존 서버·주소·환경 파일을 사용할 수 있습니다.


React 빌드 결과는 Nginx가 제공하고, 같은 주소의 `/api/` 요청은 내부 FastAPI 컨테이너로 전달한다. `/trips`, `/saved`, `/account`의 직접 접속·새로고침은 `index.html`로 처리한다. 프런트엔드의 Firebase 설정은 빌드에 들어가며 서버 API 키와 서비스 계정은 런타임 설정으로만 제공한다.

## 2026-12-15 실제 JCloud 배포 결과

배포 주소는 **http://s.jedutools.io:23133**이며 JCloud 내부 HTTP 포트 `80`으로 연결됩니다. SSH는 사용자 `ubuntu`, 호스트 `113.198.66.75`, 외부 포트 `13133`으로 접속했습니다. Xshell에 저장된 서버 RSA 공개 호스트키와 로컬 개인키를 사용했으며 기존 SSH 설정·개인키 파일은 수정하지 않았습니다.

| 항목 | 실제 확인 결과 |
| --- | --- |
| 서버 | Ubuntu 24.04, 메모리 약 4 GiB, 배포 후 남은 루트 디스크 약 15 GiB |
| Docker | Engine 29.10.2, Compose 5.8.1 설치, 부팅 시 Docker 실행 활성화 |
| 컨테이너 | `trippups-web-1`, `trippups-api-1` 모두 `healthy`, `unless-stopped` 재시작 정책 |
| 공개 포트 | 호스트 `80` → 웹 컨테이너 `8080`; API `8000`은 내부 네트워크에서만 사용 |
| 웹서버 | `nginx -t` 성공, 읽기 전용 컨테이너 유지 |
| 외부 HTTP 검사 | 홈, SPA 직접 경로 9개, 헬스, 비로그인 인증 API의 401 응답 통과 |
| 정적 파일 | 초기 JS/CSS/preload와 로컬 가이드 사진을 합쳐 11개 HTTP 200; 누락된 정적 파일·환경 파일·개발 소스는 404 |
| 관광정보 API | 문화 카테고리 5건 HTTP 200, 상세 설명 179자 HTTP 200; 스와이프 화면의 실제 장소·다음 카드 동작 확인 |
| 축제 API | 외부 `/api/festivals` HTTP 200, 진행 중·예정 축제 29건 반환 |
| Firebase | API 컨테이너에서 서비스 계정 토큰 발급 성공, 프로젝트 `trippups` 일치; 공개 모집 목록 오류 없이 조회 |
| Firebase 로그인 설정 | 기존 승인 도메인을 유지하고 `s.jedutools.io` 추가; 이메일·비밀번호·Google 로그인 UI 표시, 비로그인 `/trips` → `/login` 확인 |
| Google Maps | 기존 사이트·API 제한을 보존하고 `http://s.jedutools.io:23133/*` 추가; 외부 브라우저에서 지도와 축제 마커 표시 확인 |
| 디자인 자산 | 최종 지구본 로고, Pretendard 글꼴, 흰 배경 확인; 홈의 깨진 이미지·가로 넘침 없음 |
| 비밀 파일 | 프런트·백엔드 환경 파일 `0600`, 서비스 계정 `0640` 및 GID `10001`; 소스 아카이브와 Git 추적에서 비밀 파일 제외 |

이번 검증에서는 개인 계정으로 로그인하거나 여행 데이터를 새로 쓰지 않았습니다. 배포 사이트에서 본인 계정의 로그인·저장·새로고침·재로그인 후 유지 여부는 최종 시연 전에 확인합니다. 로그인 폼 표시, 공개 데이터 조회, 서버 자격 증명 검증은 실제 계정의 로그인·쓰기 검증과 구분합니다.

### 배포 소스와 경로

- 기준 Git 커밋: `8c7a5cacf44f` 및 이번 배포의 미커밋 Dockerfile·패키징 수정.
- 소스 릴리스: `8c7a5cacf44f-fec84defcd7e`. 아카이브에 파일별 SHA-256과 작업 트리 변경 여부를 담은 manifest를 포함했습니다.
- 실제 경로: `/home/ubuntu/trippups/releases/8c7a5cacf44f-fec84defcd7e`.
- 활성 경로: `/home/ubuntu/trippups/current` 심볼릭 링크.
- 이전 실패 시도의 소스·설정은 별도 릴리스 디렉터리에 보존했습니다. 기존 사용자 파일을 삭제하지 않았으며 Git 커밋·push는 수행하지 않았습니다.

### 배포 중 수정한 사항

1. 소스 패키지에서 누락된 `frontend/public`의 가이드 사진 7개를 포함했습니다.
2. 소스 아카이브의 일반 파일·셸 파일 권한을 각각 `0644`·`0755`로 정규화했습니다. Nginx 설정 복사 권한과 웹 정적 파일 소유자도 Dockerfile에 명시했습니다.
3. Firebase CLI 개발 의존성 `re2`의 네이티브 모듈 다운로드가 대기해 웹 빌드의 `npm ci`에 `--ignore-scripts`를 적용했습니다. 수정 후 서버에서 TypeScript·Vite 빌드가 성공했습니다. 이 웹 이미지는 Firebase CLI를 실행하지 않습니다.

### 서버 관리

서버에 SSH로 로그인한 뒤 아래 명령어를 사용합니다. `compose config`를 출력하면 환경값이 노출될 수 있으므로 검증에는 `config --quiet`를 사용합니다.

```bash
cd /home/ubuntu/trippups/current
sudo docker compose --env-file frontend/.env.local --env-file .env.deploy ps
sudo docker compose --env-file frontend/.env.local --env-file .env.deploy logs --tail 50 web api
python3 deploy/check_env.py
python3 deploy/smoke.py http://127.0.0.1:80
```

외부 컴퓨터에서도 다음 읽기 전용 검사를 실행할 수 있습니다.

```bash
python deploy/smoke.py http://s.jedutools.io:23133
```

## 2026-12-14 확인 결과 (이전 기록)

아래 표는 당시 상태입니다. JCloud 접속, Firebase 운영 규칙, TourAPI의 이후 확인 결과는 위의 최신 배포 기록과 별도 검증 문서를 기준으로 합니다.

| 항목 | 결과 |
| --- | --- |
| 제출 후보 커밋 `b94f630`의 Actions | frontend·backend·firebase 모두 성공. [실행 결과](https://github.com/sehwa-song/trippups-platform/actions/runs/49153359492) |
| 로컬 배포 이미지 | Node 24 + Nginx, Python 3.13 API 빌드 성공 |
| 컨테이너 상태 | web·api 모두 healthy |
| Nginx 검사 | `nginx -t` 통과 |
| HTTP 스모크 검사 | 홈·SPA 직접 경로·헬스·인증 API 프록시 통과. 없는 정적 파일·개발 소스·환경 파일은 404 |
| 배포 패키지 | 소스별 해시 manifest와 아카이브 체크섬 생성. `.env`·키·서비스 계정·의존성 폴더 제외 확인 |
| 로컬 웹 환경 변수 | 잘못된 따옴표·쉼표 형식 수정. 비밀 설정은 Git에 추가하지 않음 |
| JCloud 서버 | 저장된 SSH 접속 정보로 연결 거절. 서버 상태·접속 경로 확인 필요 |
| 운영 Firebase | 프로젝트 `trippups` 인증 설정 조회 성공. 현재 서비스 계정으로 Firestore DB·Rules 조회는 403. 콘솔은 Google 본인 인증 대기 |
| 실제 TourAPI | 키 미설정. 기존 축제용 키의 관광정보 조회는 HTTP 403 |

로컬 검사는 웹서버 제공·라우팅·컨테이너 상태의 근거다. 운영 Rules를 반영하거나 JCloud 외부 주소에서 로그인·저장을 완료한 상태는 아니다. 본 문서의 새 deployment CI job은 커밋·push 후 실행 결과를 확인한다.

## 서버 준비

서버의 OS·기존 서비스·사용 가능한 포트를 먼저 확인하고 Docker Engine과 Compose plugin을 준비한다. 기존 웹서버가 있다면 사용 중인 포트를 덮어쓰지 않고 JCloud에 지정된 포트를 사용한다. 외부 포트 포워딩 대상과 `APP_HTTP_PORT`를 맞춘다.

다음 파일을 서버에 별도로 준비한다. 이 파일들은 배포 아카이브에 포함하지 않는다.

| 파일 | 설정 |
| --- | --- |
| `frontend/.env.local` | `frontend/.env.example`의 웹 앱 설정. 프런트엔드 Firebase 프로젝트는 운영 프로젝트와 일치 |
| `backend/.env` | 실제 축제 키, 승인된 `TOUR_API_SERVICE_KEY`, 같은 `FIREBASE_PROJECT_ID` |
| `.env.deploy` | `.env.deploy.example`을 복사해 포트·릴리스 태그·서버의 서비스 계정 파일 경로 지정 |
| 서비스 계정 JSON | `FIREBASE_CREDENTIALS_FILE`이 가리키는 별도 파일. 이미지와 Git에 넣지 않음 |

API 컨테이너는 UID/GID `10001`로 실행한다. Linux 서버의 서비스 계정 파일은 배포 사용자 소유와 GID `10001`, 모드 `0640` 등으로 설정해 해당 컨테이너가 읽을 수 있게 한다. 파일은 `/run/secrets/firebase_admin`에 읽기 전용으로 연결한다. 서버의 Windows 로컬 자격 증명 경로를 그대로 사용하지 않는다.

Firebase Authentication의 승인 도메인과 Google Maps 브라우저 키의 사이트 제한에 실제 배포 주소를 맞춘다. 운영 Rules는 기존 소스를 백업하고 저장소 규칙과 비교·병합한 후 반영한다. 이번 일정 저장 구조는 변경된 프런트엔드와 Rules를 함께 반영해야 한다.

## 배포 파일 생성

프로젝트 루트에서 실행한다.

```powershell
python deploy/package_release.py
```

`tmp/releases/`에 소스 아카이브와 SHA-256 체크섬 파일을 만든다. 아카이브의 `release-manifest.json`에는 원본 Git SHA, 미커밋 변경 여부, 포함한 파일별 해시가 있다. 제출 버전의 SHA를 고정하려면 변경을 커밋한 뒤 패키지를 다시 만든다. 패키지에는 실제 환경 변수·개인 키·서비스 계정이 들어가지 않는다.

아카이브를 JCloud의 새 릴리스 디렉터리에 전송하고 압축을 푼다. 서버에 이전 배포가 있으면 해당 소스·환경 설정·사용하던 이미지 태그를 보관한 상태로 진행한다.

## 서버 실행

별도의 환경 설정을 준비한 릴리스 루트에서 실행한다.

```bash
python3 deploy/check_env.py
bash deploy/up.sh
```

설정 검사는 필요한 값의 존재, Firebase 프로젝트 일치, Emulator 설정 제외, 서비스 계정 프로젝트 일치 등을 확인한다. 값과 토큰은 출력하지 않는다. `up.sh`는 검사 → 이미지 빌드 → healthy 대기 순서로 진행하며, API 포트는 호스트에 공개하지 않는다.

빌드가 성공한 뒤 서비스를 교체한다. 파일 변경 후 단순 컨테이너 재시작만 하면 웹 설정은 바뀌지 않으므로, 프런트엔드 Firebase·지도 설정을 바꿨다면 이미지를 다시 빌드한다.

```bash
python3 deploy/smoke.py http://<외부주소>:<외부포트>
```

스모크 검사는 계정 데이터를 바꾸지 않는다. 다음으로 외부 브라우저에서 로그인 → 관심 저장 → 일정 생성·저장·수정·삭제 → 새로고침·재로그인을 확인한다. 잘못된 로그인, 비로그인 보호 경로, 저장 실패와 다른 사용자 접근의 결과를 기록한다. HTTPS 또는 상위 프록시가 있는 경우에도 최종 외부 주소에서 동일하게 확인한다.

## 배포 후 확인할 항목

- 실제 TourAPI와 축제 API가 정상 데이터를 반환하는지 확인한다.
- 운영 Rules가 새 날짜별 일정 문서를 허용하고 타인의 요청은 거절하는지 확인한다.
- 제출 대상 커밋의 Actions에서 새 `deployment` job도 성공했는지 확인한다.
- JCloud 접속 주소·로그인 방법·최종 SHA·검증 결과를 README와 보고서에 반영한다.

구성 참고: [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/), [Compose 환경 변수](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/), [Nginx try_files](https://nginx.org/en/docs/http/ngx_http_core_module.html#try_files).
