# TripPups 웹서비스설계 구현·검증 보고서

송세화 / 202346113 / 개인 프로젝트 / 웹서비스설계 한국어 분반

작성일 2026-12-18. **검토본: 분리 배포·외부 핵심 업무 검증 완료, 새 영상·최종 제출 전**.

저장소: https://github.com/sehwa-song/trippups-webservice-design

구현 기준 커밋: [0951f62](https://github.com/sehwa-song/trippups-webservice-design/commit/0951f62ca558de9bc976c0e2e4c6f1443d383b51)

전체 SHA: `0951f62ca558de9bc976c0e2e4c6f1443d383b51`

커밋 제목: 웹서비스설계 업무 규칙과 중복 요청 처리 보완 (2026-12-18 17:39:19 한국 시간)

해당 커밋의 [GitHub Actions 실행](https://github.com/sehwa-song/trippups-webservice-design/actions/runs/50258758273)에서 frontend·backend·firebase·deployment 4개 작업의 성공을 확인했다. deployment 작업은 CI 환경의 컨테이너 검사이며 JCloud 실제 배포와 구분한다.

보존 중인 이전 과목 주소: http://s.jedutools.io:23133/mates

이번 과목 주소: **http://s.jedutools.io:53133/mates**. JCloud VM 8080과 새 Firebase를 사용하며 이전 과목 서비스는 보존했다.

 여행자의 국내 여행 준비와 동행 모집을 돕는다. 핵심 업무는 모집글의 등록·수정·마감·재모집·삭제와 상태에 따른 연락처 공개다. 채팅·참여 승인·결제·관리자 화면은 범위 밖이다. 권한은 비로그인·본인·다른 로그인 사용자로 구분한다.


## 재사용과 이번 구현

기존 로그인·여행지 탐색·일정·메이트·추천 API·디자인을 재사용했다. 이번에는 요청 기록을 통한 중복 등록 방지, 서버의 모집 상태 검사, 일정 삭제 시 날짜 문서 정리 강제, 회귀·통합 테스트와 로컬 A/B 데이터 생성 명령을 추가했다. 가이드·준비 도구 일부는 로컬 저장소 기능이며 핵심 서버 CRUD 증거는 일정·모집글이다.


---
## ERD와 처리 구조

```mermaid
erDiagram
  AUTH_USER ||--o| USER_PROFILE : owns
  AUTH_USER ||--o{ TRIP : owns
  TRIP ||--|{ TRIP_DAY : contains
  AUTH_USER ||--o{ MATE_POST : writes
  MATE_POST ||--|| PRIVATE_CONTACT : has
  AUTH_USER ||--o{ CREATE_REQUEST : submits
  AUTH_USER ||--o{ TRAVEL_CHOICE : saves
  TRIP { string id PK
    string uid FK
    string title
    list dayPlaceIds }
  TRIP_DAY { string tripId FK
    int index PK
    list visits }
  MATE_POST { string id PK
    string ownerId FK
    string status
    string endDate }
  PRIVATE_CONTACT { string postId PK
    string email }
  CREATE_REQUEST { string requestId PK
    string kind
    string fingerprint }
```

문서 DB의 논리 관계다. 실제 경로는 `users/{uid}`, `users/{uid}/trips/{id}/days/{0..6}`, `matePosts/{id}/private/contact`, `users/{uid}/createRequests/{id}`, `users/{uid}/travelChoices/{destinationId}`다. 외래키 제약 대신 Rules의 `getAfter`·`existsAfter`와 원자적 쓰기로 필요한 관계를 검사한다.

공개 여행지·추천은 FastAPI가 처리하고, CRUD는 Firebase SDK가 Firestore 서버로 보낸다. Firestore Rules가 서버 측 최종 인증·소유권·상태·필드·원자성 검사를 담당한다. 인증은 Firebase Auth에 위임하며 비밀번호를 별도 사용자 문서에 저장하지 않는다.


---
## 상태전이

```mermaid
stateDiagram-v2
  [*] --> 모집중: 로그인·유효한 입력
  모집중 --> 모집중: 작성자의 내용·연락처 수정
  모집중 --> 마감: 작성자
  마감 --> 모집중: 작성자·기간 종료 전 재모집
  모집중 --> 기간종료: 한국 시간 종료일 경과
  마감 --> 기간종료: 한국 시간 종료일 경과
  모집중 --> 삭제: 작성자
  마감 --> 삭제: 작성자
  기간종료 --> 삭제: 작성자
  삭제 --> [*]
```

기간 종료는 DB 상태값이 아닌 서버 시각으로 계산한다. 종료일 한국 시간 24시(날짜의 UTC 자정 +15시간)가 기준이다.

| 행동 | 주체·허용 조건 |
| --- | --- |
| 등록 | 로그인·본인 UID, 유효한 입력·최대 30일·종료 전, open으로 시작, 요청 기록·공개 글·연락처 함께 생성 |
| 수정 | 작성자·모집 중·종료 전, 소유자·생성 시각 유지, 연락처와 같은 커밋 |
| 마감·재모집 | 작성자·종료 전, status와 updatedAt만 변경. 재모집과 내용 수정을 섞으면 거절 |
| 연락처 | 작성자는 본인 것 조회. 타인은 로그인·모집 중·종료 전 단건 조회만 허용 |
| 삭제 | 작성자, 공개 글과 연락처를 함께 삭제 |
| 기간 종료 후 | 수정·마감·재모집 거절, 본인 삭제는 허용 |

이미 확인한 연락처를 회수하지는 못한다. 마감 후 수정은 다시 모집한 뒤 가능하며 화면에도 이유를 표시한다.


---
## 중복 요청과 일관성

핵심 구현은 `frontend/src/features/travel/createRequest.ts`, `features/mates/mateStore.ts`, `features/trips/tripStore.ts`, `firebase/firestore.rules`다. 모집과 일정 저장 모듈의 features 경로는 frontend/src 아래다.

개선 과정에서 동시 생성 경쟁의 패배 요청이 Rules의 거절로 끝나는 경우를 발견했다. 불변 요청 기록을 서버에서 다시 조회해 같은 입력의 확정된 성공만 재사용하도록 보완했고 동시·순차 회귀 테스트로 검증했다.

작성 화면마다 요청 ID를 만들고 실패 재시도에 유지한다. 같은 ID의 사용자 전용 요청 기록에 kind·입력 SHA-256 해시·생성 시각만 저장한다. 이메일 원문·일정 내용은 남기지 않는다. 요청 기록과 리소스는 같은 트랜잭션으로 처음 생성되고 Rules는 기록의 수정·삭제를 금지한다. 같은 ID의 동시·순차 요청은 기존 결과를 확인하며, 다른 입력으로 재사용하면 거절한다. 생성 경쟁에서 진 경우 서버에 확정된 기록을 확인한 경우에만 성공을 반환한다.

삭제 후 예전 요청으로 복원되지 않는다. 다른 ID로 새로 작성하는 것은 별개의 의도적 등록이다. 새로고침으로 작성 화면을 잃으면 새 요청이므로 통신 오류 이후에는 목록을 먼저 확인한다. 같은 제목의 글 자체를 금지하지는 않는다.

일정은 1~7일·하루 4곳, 전체 중복 장소 금지, 실제 날짜·좌표·시각·축제 기간을 검사한다. 여행 메타데이터·날짜 문서는 함께 저장·삭제한다. Rules는 부모만 삭제해 날짜 문서를 남기는 요청도 거절한다. 이전 updatedAt을 트랜잭션에서 비교해 오래된 화면의 수정·삭제를 거절한다. Admin SDK는 Rules를 우회하므로 별도 운영 관리 작업은 이 보장 범위 밖이다.


---
## 주요 API

| 경로·작업 | 역할·인증 |
| --- | --- |
| `GET /health` | 공개 헬스 검사 |
| `GET /api/destinations`, `/{id}` | 공개 관광지 목록·설명 |
| `GET /api/festivals` | 공개 축제 목록 |
| `GET /api/auth/me` | Firebase Bearer 토큰 확인 |
| `POST /api/trips/plan` | 인증·입력 검증·여행 추천 |
| `saveMatePost` / `changeMateStatus` | Firestore 등록·수정·마감·재모집·삭제, Auth와 Rules 적용 |
| `saveTrip` / `deleteTrip` | Firestore 본인 일정·날짜 문서 저장·삭제, Auth와 Rules 적용 |


---
## 검증 시나리오

| 준비 상태 | 수행 동작 | 예상 결과 | 실제 결과·근거 |
| --- | --- | --- | --- |
| 본인 로그인·유효한 일정 | CRUD·재로그인 | 저장 유지·최종 삭제 | 통과: storage 테스트 |
| A 데이터·B 또는 비로그인 | A 경로 직접 요청 | 거절·기존 값 유지 | 통과: rules·storage 테스트 |
| 작성자·모집 중 | 수정→마감→재모집 | 허용 상태만 변경 | 통과: mates·storage 테스트 |
| 마감 글 | 수정 / 재모집+수정 동시 전송 | 거절·글과 연락처 보존 | 통과: mates Rules 테스트 |
| 종료 글 | 재모집·과거 날짜 등록 | 거절·요청 기록도 미생성 | 통과: mates Rules 테스트 |
| 같은 요청 ID | 동시 2회+순차 재시도 | 같은 ID·updatedAt 유지 | 통과: storage 테스트 |
| 처리한 요청 | 다른 입력·이메일 재전송 | 거절·원래 연락처 유지 | 통과: storage 테스트 |
| 등록 후 삭제 | 이전 등록 요청 재전송 | 리소스 복원 안 됨 | 통과: rules·storage 테스트 |
| 잘못된 연락처 | 글·연락처·기록 일괄 쓰기 | 전부 미저장·수정 후 재시도 성공 | 통과: mates Rules 테스트 |
| 일정·날짜 있음 | 부모만 삭제 | 거절·원본 보존 | 통과: rules 테스트 |
| 다른 화면이 먼저 수정 | 오래된 저장·삭제 | 충돌·최신 내용 유지 | 통과: storage 테스트 |
| 최대 7일·28개 축제 | 요청 기록과 함께 생성 | Rules 평가 한도 내 성공 | 통과: rules 테스트 |

실행 명령과 로컬 A/B 계정은 루트 README에 있다. 구현 기준은 0951f62이며 해당 CI도 성공했다. 새 외부 주소에서 API 인증·A/B 권한과 모집글 CRUD·상태전이·새로고침 유지를 추가 확인했다. 새 영상·LMS 제출은 아직 미완료다.


---
## 실제 검증 결과와 화면 확인

검증일: 2026-12-18. 제품 코드·Rules를 대상으로 실행했다. 이전 과목의 운영 DB와 개인 계정 데이터는 변경하지 않았다. 분리 배포 시 새 Firebase에만 전용 A/B 계정·예시 데이터를 생성했다.

| 검사 | 실제 결과 | 범위 |
| --- | --- | --- |
| 프런트 단위 테스트 | 26개 통과 | 검증·추천·편집·모집 상태 규칙 |
| Firebase 통합·Rules | 28개 통과 | 실제 Auth·Firestore Emulator, 화면 우회 직접 요청 |
| 백엔드 테스트 | 10개 통과 | 인증·입력·추천·API 응답, 외부 응답은 모의 처리 |
| TypeScript·제품 빌드 | 통과 | npm run build |
| GitHub Actions (0951f62) | 4개 작업 성공 | frontend·backend·firebase·deployment, 실행 ID 50258758273 |
| 예시 데이터 명령 | 2회 연속 성공 | A/B 계정·글·일정 중복 생성 없음 |

### 실제 로컬 화면 검증

| 준비·동작 | 예상 결과 | 실제 결과 |
| --- | --- | --- |
| A 로그인 후 새 글 등록→새로고침 | 글 1개 유지 | 1개 표시, 오류 안내 없음 |
| A 본인 글 마감 | 수정 제한·이유 표시 | 수정 버튼 비활성·재모집 안내 |
| 마감 직후 새로고침 | 마감 유지 | 본인 목록에서 마감 유지 |
| A 재모집→제목 수정→새로고침 | 수정 결과 유지 | 변경 제목 표시 |
| 로그아웃 후 /trips 직접 접근 | 로그인 요구 | /login 이동 |
| B 로그인 후 A 글 조회 | 관리 버튼 없음 | 연락처 보기만 표시 |

거절된 직접 요청·중복·저장 실패 후 DB 상태는 자동화 테스트로 확인했다. 화면의 버튼 제한과 서버 권한 검사는 구분한다. 새 외부 53133에서도 A 이메일 로그인·모집글 등록·수정·마감·새로고침 유지·재모집·삭제를 통과했다. B 화면에는 A 글의 관리 버튼이 없고 본인 일정이 표시됐다. B의 A 일정 직접 조회는 서버에서 거절됐다. 새 영상은 남아 있다.

---
## 분리 배포 현황

이전 과목 제출 서비스를 보존하기 위해 서버의 실행 환경과 Firebase를 분리했다. 새 서버 VM을 추가하지 않고 기존 VM의 별도 HTTP 포트와 별도 Compose 네트워크를 사용한다.

| 항목 | 이전 과목 | 웹서비스설계 |
| --- | --- | --- |
| 서버 폴더 | /home/ubuntu/trippups | /home/ubuntu/trippups-webservice |
| Compose·이미지 접두사 | trippups | trippups-webservice |
| VM HTTP 포트 | 80 | 8080 |
| 외부 주소 | s.jedutools.io:23133 | s.jedutools.io:53133 |
| Firebase 프로젝트 | trippups | trippups-webservice-202346113 |
| 인증·DB·Rules | 기존 환경 보존 | 별도 프로젝트·새 A/B 계정 |

새 Firestore는 서울 asia-northeast3의 Standard DB로 freeTier를 확인했고 결제는 연결하지 않았다. 이메일/비밀번호·Google 제공업체와 Rules를 새 프로젝트에 적용했다. 실제 Google 계정 로그인은 미검증이다. Maps는 기존 Google Cloud 프로젝트의 새 키를 쓰며 새 주소 리퍼러·Maps API로 제한했다. 기존 지도 키·결제 설정은 유지하며 사용량은 공유한다.

### 확인한 결과

- 새 웹·API 모두 healthy. 내부 8080·외부 53133의 화면 경로·API 프록시·헬스·비공개 파일 404 검사 통과.
- 외부 새 API에서 A 토큰 HTTP 200·동일 UID, 이전 API에서 같은 토큰 HTTP 401. B의 A 일정 조회 거절·모집 중 연락처 조회 확인.
- 외부 화면에서 모집글 CRUD·마감·새로고침 유지·수정 비활성·재모집·B 권한 확인. Google 지도 타일 표시·오류 화면 부재 확인.
- 기존 릴리스 경로·컨테이너 ID·시작 시각·이미지 ID와 환경 파일 4개 해시가 배포 전후 동일. 기존 80 포트 스모크 검사도 통과.
- 분리 배포 검사 3개 통과. 기존 Compose명·이미지명·포트·Firebase·서비스 계정 혼용을 거절하도록 보완.

배포 릴리스는 e401bc441e69-49739edbdd16이다. e401bc4와 분리 배포용 미커밋 설정 변경을 포함하며 manifest의 파일 126개 SHA-256을 서버에서 대조했다. 이번 배포 검사 변경의 CI는 새 커밋 후 별도 확인한다.

JCloud 상세의 기존 할당 53133 → 8080을 사용했으며 포트 설정은 변경하지 않았다. 남은 작업은 실제 Google 계정 로그인·외부 일정 CRUD 전체 화면 시연·새 영상·최종 커밋·LMS 제출이다.

---
## 자료·AI 활용

기존 코드·자료 이력은 `docs/development-log/`, 사진 출처는 `docs/guide-photo-credits.md`에 있다. 이번에는 Codex로 코드·테스트·문서 초안을 작성하고 실제 SDK·Rules·테스트 결과와 대조해 수정했다. 제출자는 상태 검사·DB 처리 코드를 직접 설명해야 한다.

- Firebase 원자적 쓰기: https://firebase.google.com/docs/firestore/manage-data/transactions
- Rules 조건: https://firebase.google.com/docs/firestore/security/rules-conditions
- 요청 내용 해시 라이브러리(MIT): https://github.com/paulmillr/noble-hashes
- 사용자 제공 `Term_Project_안내문 (2).pdf`, 웹서비스설계 한국어 분반


### 개인 기여·남은 제출 작업

송세화 1인 프로젝트다. 기존 서비스의 개발 기록과 이번 변경을 구분하고, 이번에는 요청 중복 방지·모집 상태 검사·일정 원자적 삭제·관련 테스트·실행 및 설계 문서를 보완했다. AI 활용 부분은 위와 같으며, 제출자는 전체 업무 흐름과 코드를 직접 설명해야 한다.

이번 구현의 기준은 0951f62ca558de9bc976c0e2e4c6f1443d383b51이며 같은 커밋의 CI 4개 작업이 성공했다. 이 보고서 수정은 해당 구현 이후의 문서 보완이다. LMS 최종 제출 SHA에는 보고서 보완까지 커밋·push한 버전을 적고, 본문의 구현 기준 SHA와 구분한다. 이전 과목의 df4a479 또는 CI를 이번 수정 완료 근거로 사용하지 않는다.

사용자가 이전 과목 서비스를 보존하는 분리 배포를 선택했다. 기존 폴더·컨테이너·80 포트·Firebase trippups는 유지하고 새 폴더·Compose 프로젝트·8080 포트·Firebase trippups-webservice-202346113을 사용한다. 새 외부 주소는 http://s.jedutools.io:53133 이다. 상세 상태와 검증 범위는 분리 배포 현황에 기록했다.

새 환경의 운영 계정 A/B와 예시 데이터를 준비했고 외부 핵심 업무 검증을 완료했다. 새 주소를 사용한 1~3분 영상으로 정상 흐름·대표 예외·규칙 검사 코드·DB 반영 과정을 설명한다. 새 영상과 LMS 제출은 아직 완료로 기록하지 않는다.

이번 안내문 마감은 2026-12-18 23:59 한국 시간이다. 교수의 저장소 열람 권한, 영상 공유 권한, 운영 서비스 유지, 보고서 PDF·LMS 제출 완료는 최종 제출 시 확인한다. 운영 계정 비밀번호·서버 키는 보고서와 저장소에 넣지 않는다.
