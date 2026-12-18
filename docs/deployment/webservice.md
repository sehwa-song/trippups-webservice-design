# 웹서비스설계 분리 배포

2026-12-18. 사용자가 이전 과목 제출 서비스를 보존하는 방식을 선택했다. 새 서비스는 JCloud VM을 함께 쓰되 실행 폴더·Compose 프로젝트·이미지·HTTP 포트·Firebase 인증/DB/Rules·서버 계정을 분리했다.

| 항목 | 이전 과목 (보존) | 웹서비스설계 |
| --- | --- | --- |
| 서버 폴더 | `/home/ubuntu/trippups` | `/home/ubuntu/trippups-webservice` |
| Compose 프로젝트 | `trippups` | `trippups-webservice` |
| 웹 컨테이너 | `trippups-web-1` | `trippups-webservice-web-1` |
| API 컨테이너 | `trippups-api-1` | `trippups-webservice-api-1` |
| 이미지 접두사 | `trippups` | `trippups-webservice` |
| VM HTTP 포트 | 80 | 8080 |
| 외부 주소 | `http://s.jedutools.io:23133` | **`http://s.jedutools.io:53133`** |
| Firebase | `trippups` | `trippups-webservice-202346113` |
| 인증/DB | 기존 사용자·데이터 유지 | 별도 사용자·Firestore·Rules |

새 Firestore 기본 DB는 서울 `asia-northeast3`의 Standard이며 생성 결과 `freeTier: true`를 확인했다. 별도 결제를 연결하지 않았다. 새 프로젝트에서 이메일/비밀번호·Google 로그인 제공업체를 활성화하고 새 Rules를 배포했다. Google 로그인 버튼 표시와 제공업체 설정은 실제 Google 계정 로그인 완료와 구분한다.

서버 API는 새 프로젝트 전용 `trippups-token-verifier` 서비스 계정을 사용한다. 이 계정에는 별도 데이터 관리자 IAM 역할을 부여하지 않았다. 사용자 CRUD는 Firestore Rules로 검사하고 FastAPI는 토큰을 검증한다. 공공데이터 API 키는 기존 설정에서 읽어 새 환경에 복사했으며 기존 파일은 변경하지 않았다.

Google Maps는 Maps API가 활성화된 기존 Google Cloud 프로젝트에 새 브라우저 키를 만들었다. 리퍼러는 `http://s.jedutools.io:53133/*`, 허용 API는 Maps JavaScript API로 제한했다. 기존 지도 키·리퍼러·결제 설정은 변경하지 않았다. Maps 프로젝트와 사용량/결제 한도는 공유하며 새 Firebase 인증·DB와는 별개다. 외부 브라우저에서 지도 타일 표시와 오류 화면 부재를 확인했다.

처음에는 내부 8081로 검증했고, JCloud 인스턴스 상세에서 미리 할당된 **외부 53133 → VM 8080**을 확인해 새 서비스만 8080으로 옮겼다. JCloud 포트 설정과 기존 23133 → 80 연결은 변경하지 않았다.

## 배포 소스와 확인한 범위

- 구현 기준: `0951f62ca558de9bc976c0e2e4c6f1443d383b51`.
- 릴리스: `e401bc441e69-49739edbdd16`, 기준 Git e401bc4와 분리 배포를 위한 미커밋 Compose·실행 검사 변경을 포함한다.
- 활성 경로: `/home/ubuntu/trippups-webservice/current` → `releases/e401bc441e69-49739edbdd16`.
- 소스 패키지 126개 파일의 SHA-256을 서버에서 manifest와 대조했다. 실제 환경 파일·서비스 계정은 패키지에서 제외하고 SSH로 별도 준비했다.
- 새 웹·API 모두 healthy. 최종 내부 8080과 외부 53133의 SPA 경로·헬스·인증 프록시·비공개 파일 404 검사가 통과했다.
- 새 Firebase에 A/B 운영 테스트 계정·예시 모집글·일정을 만들었다. 실제 JCloud API에서 A 토큰 검증 HTTP 200, B의 A 일정 조회 거절, 모집 중 연락처 조회를 확인했다.
- 외부 53133의 실제 화면에서 A 이메일 로그인·임시 글 등록·수정·마감·새로고침 후 마감 유지·수정 비활성·재모집·삭제를 확인했다. B로 로그인해 A 글에는 연락처 보기만 표시되고 B의 본인 일정이 표시됨을 확인했다. 임시 글은 삭제했고 기존 A/B 예시 글·일정은 유지했다.
- 외부 새 API가 새 Firebase의 A 토큰을 HTTP 200으로 검증하고, 이전 23133 API는 같은 토큰을 HTTP 401로 거절함을 확인했다. B의 A 일정 직접 조회도 Firestore에서 거절됐다.
- 기존 릴리스 경로·컨테이너 ID·시작 시각·이미지 ID와 환경 파일 4개의 해시가 배포 전후 동일함을 확인했다. 기존 80 포트의 스모크 검사도 통과했다.
- 실제 Google 계정 로그인·외부 일정 CRUD의 전체 화면 시연·새 영상·LMS 최종 제출은 아직 완료로 기록하지 않는다. 이메일 로그인과 공개 모집글 업무 흐름을 검증한 범위와 구분한다.

## 안전한 재배포

새 릴리스 폴더에서 `deploy/.env.webservice.example`을 `.env.deploy`로 복사하고 새 프로젝트의 프런트 설정·백엔드 설정·서비스 계정만 준비한다. 기존 `/home/ubuntu/trippups/current`에서 명령을 실행하지 않는다.

```bash
cd /home/ubuntu/trippups-webservice/current
python3 deploy/check_env.py --profile webservice
sudo bash deploy/up_webservice.sh
python3 deploy/smoke.py http://127.0.0.1:8080
python3 deploy/smoke.py http://s.jedutools.io:53133
```

검사는 새 Compose 프로젝트명·이미지명·Firebase 프로젝트를 강제하고 기존 80·7777 포트를 거절한다. 셸 환경의 Compose 이름·포트·Firebase 프로젝트 덮어쓰기도 검사한다. 로컬 회귀 테스트 3개가 통과했으며 CI에도 검사를 추가했다. 이 추가 변경의 CI 결과는 아직 새 커밋 전이므로 확정하지 않는다.

```powershell
python -m unittest discover -s deploy -p test_check_env.py -v
```

새 Rules를 적용할 때는 대상 프로젝트를 반드시 명시한다.

```powershell
node frontend/node_modules/firebase-tools/lib/bin/firebase.js deploy --only firestore:rules --config firebase/firebase.json --project trippups-webservice-202346113
```

`--project trippups`는 이전 서비스이므로 이번 배포에 사용하지 않는다. 기존 Firebase 사용자나 DB를 새 프로젝트로 자동 복제하지 않는다. 생성한 운영 테스트 계정의 비밀번호는 Git 제외 경로 `tmp/isolated/LMS_운영_테스트계정.txt`에만 보관하며 LMS에만 입력한다.
