# Memory

카드를 뒤집어 짝을 맞추는 메모리 게임입니다. Palm OS 시절 메모리/집중력 게임 계보의 웹 버전으로, [minehunt-web](https://github.com/wall72/minehunt-web), [vexed-web](https://github.com/wall72/vexed-web), [bejeweled-web](https://github.com/wall72/bejeweled-web), [sokoban-web](https://github.com/wall72/sokoban-web), [rushhour-web](https://github.com/wall72/rushhour-web), [lightsout-web](https://github.com/wall72/lightsout-web), [samegame-web](https://github.com/wall72/samegame-web), [fruitsnine-web](https://github.com/wall72/fruitsnine-web), [summing-web](https://github.com/wall72/summing-web)과 같은 인프라 위에 만들었습니다. 설치나 빌드 없이 정적 HTML/CSS/바닐라 JS로 동작합니다.

**플레이:** https://wall72.github.io/memory-web/

## 게임 방법

- 카드를 눌러 뒤집고, 두 번째 카드를 누릅니다. **카드 두 장을 뒤집으면 1수**로 셉니다.
- 두 기호가 같으면 쌍이 열린 채로 남고 초록 테두리로 표시됩니다. 다르면 약 0.7초 뒤 두 카드가 다시 뒤집히니 위치를 기억하세요. 틀린 쌍이 보이는 동안의 추가 탭은 무시됩니다.
- 목표는 **모든 쌍을 최대한 적은 수로 찾는 것**입니다. 기록은 모드별로 따로 저장되고, 이동 수 적은 순, 그다음 시간 짧은 순으로 정렬됩니다.
- **모드:** 보통은 4×4, 8쌍. 어려움은 6×5, 15쌍. 진행 중에 모드를 바꾸면 현재 게임이 사라집니다(확인 대화상자).
- 모든 쌍을 찾으면 결과 화면에서 이름을 입력해 기록을 저장합니다. "익명으로 저장"도 가능합니다. 타이머는 첫 카드를 뒤집은 순간부터 셉니다.

## 주요 기능

- 세로/가로 화면에 대응하는 반응형 레이아웃, 모바일 탭, 키보드(N 새 게임)
- CSS 3D 뒤집기 애니메이션 (상태는 즉시 적용되어 애니메이션이 입력을 막지 않음)
- 순수 로직(`logic.js`) 분리: 덱 배분, 뒤집기 상태 기계, 완벽 기억 플레이어 시뮬레이션, 리더보드 정규화 — 단위 테스트가 모드별 덱 1,000개씩 기호 쌍 수와 셔플 균일성, 완벽 기억 기준 이동 수 분포(보통 중앙값 12수, 어려움 24수)를 검증
- 기호마다 모양과 색을 다르게 해 구분이 쉽습니다
- 진행 중인 게임 자동 저장·복원 (새로고침해도 이어서 플레이)
- 게임 종료 시 사용자명 입력 (최대 12자, 다음 게임에 기억)
- 모드별로 최대 20개까지 저장되는 리더보드: 기본은 기기별 로컬 저장, `config.js`에 Google Apps Script URL을 설정하면 서버(Google 스프레드시트) 공유 리더보드 (GitHub Pages/로컬/자체 서버 어디서나 동일, 서버 장애 시 로컬로 대체. 설정 방법: `server/apps-script/README.md`. GitHub Pages 배포 시에는 레포 변수 `LEADERBOARD_API_URL`로 주입되며, 실제 URL은 커밋하지 않습니다)
- `localStorage` 키는 전부 `memory-` 접두사 (같은 오리진의 다른 게임과 충돌 방지)
- English/한국어 UI (기본 English, 헤더의 EN|KO 토글로 전환)와 How to Play 팝업
- PWA: 홈 화면에 설치하고 오프라인에서도 실행. 실제 PNG `apple-touch-icon.png`(180×180)를 포함하고, 아이콘 링크에는 게임별 쿼리(`?v=memory3`)를 붙입니다
- 단위 테스트 + Playwright E2E 테스트, GitHub Pages 자동 배포

## 로컬 실행

`index.html`을 브라우저에서 바로 열어도 되지만, 로컬 서버로 여는 것을 권장합니다.

```bash
python3 -m http.server 8000
# 또는
npx http-server -p 8000
```

브라우저에서 `http://localhost:8000`을 엽니다.

## 테스트

```bash
npm test                 # 단위 테스트 (Node 내장 러너, Node 18 이상)
npm ci                   # E2E 준비: 의존성 설치
npx playwright install chromium
npm run test:e2e         # Playwright E2E (모바일/데스크톱)
```

- 단위 테스트: 덱 배분 보장(모드별 1,000개: 기호마다 정확히 2장 + 셔플 균일성), 완벽 기억 이동 수 분포, 뒤집기 상태 기계(불일치 시 세 번째 탭 무시 포함), 저장 형식 검증, 리더보드 정렬(이동 수·시간 오름차순·모드별 상위 20개), Apps Script 검증/정렬
- E2E 테스트(`e2e/game.spec.js`): 보드 배치와 셸 캐시 버전(`memory-v1`), 뒤집기 흐름, 어려움 모드, 저장 복원 후 클리어와 기록 저장, 기호 색 대비, 기록 화면, 언어 전환, 게임 방법 팝업

## 배포

`main` 브랜치에 푸시하면 `.github/workflows/pages.yml`이 단위·E2E 테스트를 실행하고, 모두 통과하면 GitHub Pages에 배포합니다. 처음 한 번은 레포 **Settings > Pages > Source를 GitHub Actions로** 설정해야 합니다. 리더보드 URL은 푸시 전에 레포 변수 `LEADERBOARD_API_URL`에 등록하는 것을 권장합니다(첫 배포부터 연결 상태가 되도록).

## 제한 사항

- 효과음은 없습니다.
- 서버 리더보드는 선택 사항이며 URL을 설정해야 동작합니다. 기록은 서버에서 재현 검증하지 않습니다(모드와 이동 수·시간 범위만 검사).

## 크레딧과 라이선스

- 원작 계보: Memory / Concentration (Palm OS). 카드는 이미지 없이 CSS와 유니코드 기호로 그립니다.
- 코드: [MIT License](LICENSE)
