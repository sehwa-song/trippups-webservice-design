# Firebase 인증·저장

> 분리 배포 추가 기록: 웹서비스설계는 새 `trippups-webservice-202346113`에 Auth·Firestore·Rules를 적용했습니다. 기존 `trippups`에는 이번 Rules를 적용하지 않았습니다. 새 공개 주소 `http://s.jedutools.io:53133`에서 로그인·모집글 CRUD·상태전이·A/B 권한 검증을 완료했습니다. 자세한 현재 상태는 `docs/deployment/webservice.md`를 기준으로 합니다. 아래 날짜별 미반영 설명은 당시 상태입니다.

> 웹서비스설계(2026-12-18): 요청 기록과 모집 상태 규칙을 추가했습니다. 이번 버전은 운영 미배포이며 프런트와 Rules를 함께 반영해야 합니다. 로컬 A/B 계정·초기 데이터·실행 명령은 루트 README, 최신 설계·검증은 `docs/webservice-design.md`를 기준으로 합니다.

Firebase Authentication에서 이메일/비밀번호와 Google 로그인을 활성화하고, Google 제공업체 설정에 프로젝트 지원 이메일을 지정합니다. Authentication의 승인된 도메인에 로컬 및 배포 도메인을 등록합니다. Firebase 콘솔에서 가져온 웹 앱 설정을 `frontend/.env.local`에 추가합니다. 항목은 [환경 변수 예제](./.env.example)를 참고합니다. [Firebase Google 로그인](https://firebase.google.com/docs/auth/web/google-signin)

## FastAPI 인증

`backend/.env`의 `FIREBASE_PROJECT_ID`에 웹 앱과 같은 프로젝트 ID를 설정합니다. 로컬 FastAPI에서 서비스 계정으로 인증하는 경우 `GOOGLE_APPLICATION_CREDENTIALS`에 저장소 밖 서비스 계정 JSON의 절대 경로를 설정합니다. 실행 환경에서 Application Default Credentials를 제공하는 경우 해당 환경의 자격 증명을 사용할 수 있습니다. [Firebase Admin SDK 설정](https://firebase.google.com/docs/admin/setup)

로그인 후 프런트엔드는 Firebase SDK에서 ID 토큰을 받고 `Authorization: Bearer <ID 토큰>`으로 `GET /api/auth/me`에 전달합니다. FastAPI는 Admin SDK로 토큰을 검증하고 `uid`, `email`, `emailVerified`를 반환합니다. 토큰이 누락되거나 유효하지 않으면 HTTP 401을 반환합니다. 기존 공개 여행지·축제 API는 기존 경로로 접근할 수 있습니다. [Firebase ID 토큰 검증](https://firebase.google.com/docs/auth/admin/verify-id-tokens)

## Cloud Firestore 사용자 프로필 및 여행지 저장

Cloud Firestore 데이터베이스를 준비하고 아래 문서 경로를 사용할 프로젝트에 규칙을 적용합니다.

| 경로 | 저장 내용 |
| --- | --- |
| `users/{uid}` | `uid`, `displayName`, `photoURL`, `bio`, `preferredLanguage`, `travelInterests`, `createdAt`, `updatedAt` |
| `users/{uid}/travelChoices/{destinationId}` | TourAPI 콘텐츠 ID별 여행지 스냅샷, 소개, 선택 상태와 서버 타임스탬프 |
| `users/{uid}/travelPreferences/main` | 프로필 최초 생성 시 불러오는 기존 선호 카테고리 데이터 |
| `users/{uid}/trips/{tripId}` | `schemaVersion: 2`, 여행명, 지역, 기간, 예산, 스타일, 날짜별 ID 목록과 서버 타임스탬프 |
| `users/{uid}/trips/{tripId}/days/{0..6}` | 일자 인덱스, 방문 목록, 장소 ID 목록, 서버 타임스탬프. 축제 일자는 UTC 자정의 Firestore Timestamp |
| `matePosts/{postId}` | 공개 모집 제목·닉네임·지역·기간·속도·관심사·소개·작성자 UID·모집 상태·서버 시각 |
| `matePosts/{postId}/private/contact` | 작성자가 입력한 연락 이메일과 서버 수정 시각. 목록 조회 불가 |

최초 로그인 시 인증 프로필의 닉네임과 사진을 가져오고, 기존 선호 카테고리가 있으면 새 프로필에 복사합니다. 이후 `/account`와 스와이프 화면은 `travelInterests`를 함께 사용합니다. 언어 기본값은 한국어입니다. 인증 이메일은 Firebase Authentication에서 가져옵니다. 사용자 문서는 본인 전용이며, 공개 표시용 데이터가 필요해지면 공개 범위를 정해 별도 문서로 관리할 수 있습니다. [Firestore 필드 접근 제어](https://firebase.google.com/docs/firestore/security/rules-fields)

사진은 Google에서 제공한 HTTPS URL 또는 브라우저에서 256px 정사각형 JPEG로 압축한 이미지 데이터로 저장합니다. 업로드 입력은 최대 10MB, 저장하는 JPEG 문자열은 최대 120,000자로 제한합니다. 사진 저장에는 Cloud Storage 설정이 필요하지 않습니다.

관심 있음과 관심 없음은 각각 `interested`, `dismissed`로 기록합니다. 관심 목록에서 제거하면 상태가 `removed`로 바뀌어 선택 이력이 남고 동일한 여행지는 덱에서 계속 제외됩니다. 일정 생성은 관심 상태의 콘텐츠 ID를 추천 요청에 사용합니다.

[`firestore.rules`](./firestore.rules)의 `users` 경로는 본인 UID의 프로필 단건 조회·생성·수정과 여행지·일정 접근만 허용합니다. 별도 `matePosts`의 공개 범위는 아래에 설명합니다. 프로필은 필드와 값의 범위를 검증하고 UID 및 생성 시각 수정을 차단합니다. 운영 적용 전 Firebase 콘솔에서 기본 데이터베이스와 배포 중인 규칙을 확인합니다. 기본 데이터베이스를 새로 생성해야 한다면 프로젝트 담당자가 리전을 결정합니다. 생성 후 위치 변경이 불가능하므로 한국 사용자 중심 서비스에는 서울 리전(`asia-northeast3`)을 우선 검토합니다. 운영 규칙을 확인하고 변경분을 병합한 뒤 `firebase/`에서 `firebase deploy --only firestore:rules --project <프로젝트-ID>`로 적용합니다. 프로필·기존 여행 기능의 운영 반영 이력은 `docs/deployment/jcloud.md`에 있습니다. 이번 변경의 운영 반영은 별도입니다. [Firestore 위치](https://firebase.google.com/docs/firestore/locations) [보안 규칙](https://firebase.google.com/docs/firestore/security/get-started?hl=ko)

로컬 검증에는 `firebase/`에서 `firebase emulators:start --only auth,firestore --project demo-trippups`를 실행합니다. 웹 개발 서버에 같은 데모 프로젝트 ID와 `VITE_USE_FIREBASE_EMULATORS=true`를 설정하면 인증·저장 요청이 로컬 에뮬레이터로 연결됩니다. FastAPI를 테스트하려면 실행 프로세스에도 `FIREBASE_PROJECT_ID=demo-trippups`와 `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`를 설정합니다. 에뮬레이터 설정은 로컬 데모 프로젝트에 사용합니다. [Firebase 로컬 에뮬레이터](https://firebase.google.com/docs/emulator-suite/connect_auth)

내 여행은 로그인한 사용자의 소유 경로에서만 조회·생성·변경·삭제할 수 있습니다. 여행 기간은 1~7일, 하루 방문 목록은 최대 4곳입니다. 일정 생성 API는 기존 Firebase Admin 인증 설정과 `TOUR_API_SERVICE_KEY`를 사용합니다. 일정 규칙을 운영에 추가하기 전에 배포 중인 규칙과 비교하세요. [추천·일정 구성도](../docs/architecture/trip-planner.md)

## 일정 저장의 원자성과 호환성

여행 정보와 날짜별 문서를 하나의 배치/트랜잭션으로 저장하며 `getAfter`로 ID 목록과 수정 시각을 대조합니다. 하루 방문 수, 중복, 좌표·시각·카테고리, 실제 달력 날짜·축제 방문일을 Rules에서도 검사합니다. 날짜 문서만 수정·삭제하는 요청은 거절합니다. 프런트엔드 `tripStore`가 이 저장 규약을 구현합니다.

기존에 `days`를 여행 문서에 넣은 일정은 계속 조회하며 다음 수정 저장 때 새 형식으로 전환합니다. 일정 축소·삭제 시 날짜 문서도 함께 정리합니다. 새 Rules와 변경된 프런트엔드는 함께 반영해야 합니다. 운영 Rules의 이번 변경 적용 여부는 확인하지 않았습니다.

## Emulator 자동화와 제품 화면 검증

Node 24.12 이상, Java 21 이상을 준비하고 `frontend/`에서 `npm.cmd ci` 후 `npm.cmd run test:firebase`를 실행합니다. 공식 `@firebase/rules-unit-testing`과 실제 제품 저장 모듈을 사용한 23개 테스트가 로컬에서 통과했습니다. 테스트는 `demo-trippups`, `127.0.0.1:8080`, `127.0.0.1:9099`만 사용합니다.

제품 화면을 확인하려면 터미널을 나눠 `frontend/`의 `npm.cmd run emulators`, `backend/`의 `.\.venv\Scripts\python.exe -m tests.serve_demo`, `frontend/`의 `npm.cmd run dev:emulator`를 실행하고 `http://127.0.0.1:5174/trips`를 엽니다. 상세 결과·재현 방법·운영에서 남은 확인은 [Firebase 검증 기록](../docs/verification/firebase.md)을 참고합니다.

## 여행 메이트 공개 범위

`matePosts`는 게스트도 읽는 별도 공개 컬렉션이며 기존 `users` 문서의 비공개 정책을 유지합니다. 공개 문서에는 연락 이메일 필드를 허용하지 않습니다. 연락처는 로그인한 회원이 모집 중이고 한국 시간으로 여행 종료일이 지나지 않은 글에서 단건 조회할 수 있습니다. 작성자는 마감·기간 종료 후에도 본인 연락처를 조회합니다. 마감·만료는 이후 조회를 제한하며, 이미 확인한 이메일을 회수하지는 않습니다.

등록은 공개 글과 연락처를 하나의 배치로 저장합니다. 수정·상태 변경·삭제는 서버 수정 시각으로 충돌을 확인하며, 삭제는 연락처와 공개 글을 같은 트랜잭션에서 제거해야 합니다. Rules에서도 소유권·필드·실제 날짜·최대 30일·서버 시각과 원자적 생성/삭제를 검증합니다. 제품 코드와 이 Rules를 함께 배포해야 하며 이번 추가 상태·요청 기록 규칙은 운영에 아직 반영하지 않았습니다.


## 웹서비스설계 신규 등록 규약

`users/{uid}/createRequests/{requestId}`에 kind·SHA-256 fingerprint·createdAt을 저장합니다. 본인만 단건 조회할 수 있고 수정·삭제·목록 조회는 거절합니다. 등록 대상 ID는 요청 ID와 같으며 Rules가 요청 기록과 리소스의 최초 동시 생성을 강제합니다. 프런트는 실패 시 같은 ID를 유지하고 서버에 이미 확정된 결과를 재사용합니다. 삭제 후에는 기록만 남아 예전 등록 요청으로 복원할 수 없습니다. 원문 연락처·일정은 기록하지 않습니다.

모집 내용 수정은 모집 중·기간 종료 전에만 허용하고, 마감·재모집 요청은 상태·수정 시각만 바꿀 수 있습니다. 만료된 글은 재모집할 수 없습니다. 일정 삭제는 최대 7개의 날짜 문서가 모두 사라져야 서버가 허용합니다.
