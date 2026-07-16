# 🦖 Dino Derby — 사내 이벤트용 실시간 공룡 경주

> ⚠️ **구조가 바뀌었어요!** 이전 버전은 `src/`, `public/` 폴더로 나뉘어 있었는데, 업로드 과정에서 폴더 구조가 깨지고 `package.json`에 다른 파일 내용이 잘못 들어가는 문제가 있었어요.
> 그래서 이번 버전은 **폴더 없이 파일 7개가 전부 최상위에 있는 평평한(flat) 구조**로 바꿨습니다. 훨씬 실수할 여지가 적어요.

## 🔧 기존 레포(`hana0728/dino-derby`)를 고치는 방법

1. 기존 저장소의 파일들을 전부 삭제하거나, 아예 저장소를 지우고 새로 만드세요.
   - 삭제: 각 파일 클릭 → 우측 상단 휴지통 아이콘 → Commit
   - 또는 저장소 자체를 삭제하고(Settings 맨 아래 Danger Zone) 동일한 이름으로 새로 생성
2. 이 zip 안의 **7개 파일을 전부 한 번에 드래그해서 업로드** (폴더 없이, 파일만!)
   - `index.js`, `raceEngine.js`, `index.html`, `host.html`, `package.json`, `package-lock.json`, `README.md`, `.gitignore`
3. Commit changes
4. Render 대시보드 → 해당 서비스 → **Manual Deploy** → **Deploy latest commit**

이번엔 `package.json`을 절대 직접 수정하지 마시고, 그냥 이 파일 그대로 통째로 덮어써주세요 (안에 `scripts.start`가 정확히 들어있어요).

---

각자 핸드폰으로 접속해서 공룡에 베팅하고, 실시간으로 응원/야유를 날리며 즐기는 게임입니다.
빔프로젝터/TV에는 호스트 화면을, 참가자들은 각자 폰으로 참가자 화면을 띄웁니다.

이번 게임은 **DB가 필요 없어요** (한 번의 이벤트용 레이스라 계정/영구저장 없이 서버 메모리만으로 충분합니다).
그래서 지난번 블랙잭보다 배포가 훨씬 간단합니다 — Render 하나만 있으면 끝!

---

## 1. 화면 구성

| 화면 | 주소 | 용도 |
|---|---|---|
| 참가자 화면 | `https://너의주소.onrender.com/` | 각자 핸드폰으로 접속, 이름 입력 → 공룡 선택 → 응원/야유 |
| 호스트 화면 | `https://너의주소.onrender.com/host` | 진행자의 노트북/빔프로젝터에 띄우는 큰 화면 |

---

## 2. Render 배포하기 (5분)

1. 압축 푼 `dino-derby/` 폴더를 GitHub 저장소에 업로드
   ```bash
   cd dino-derby
   git init
   git add .
   git commit -m "init: dino derby"
   git branch -M main
   git remote add origin <너의 GitHub 저장소 주소>
   git push -u origin main
   ```
2. https://render.com 로그인 → **New +** → **Web Service**
3. 방금 만든 저장소 선택
4. 설정:
   - **Name**: 원하는 이름 (예: `dino-derby`)
   - **Region**: Singapore
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free
   - 환경변수는 **필요 없음** (DB 연결 안 함)
5. **Create Web Service** 클릭 → 몇 분 후 `https://dino-derby.onrender.com` 같은 주소 생성

---

## 3. 이벤트 당일 진행 순서

1. **이벤트 시작 5~10분 전에 호스트 화면(`/host`)을 미리 열어두세요.**
   → Render 무료 서버는 15분간 아무도 안 쓰면 잠드는데, 미리 열어두면 사람들 접속할 때 서버가 이미 깨어있는 상태라 딜레이가 없습니다.
2. 호스트 화면에 뜨는 **QR코드 또는 주소**를 화면에 띄워서 사람들이 각자 폰으로 스캔/입력해서 참가하게 합니다.
3. 사람들이 이름 입력 → 공룡 선택(베팅)까지 마치면, 호스트 화면에서 **"🏁 베팅 시작하기"** 버튼을 누르세요.
4. 5초 카운트다운 후 자동으로 레이스가 시작되고, 참가자들은 각자 폰에서 **응원(+5m)** / **야유(20% 확률로 미끄러짐)** 버튼을 누를 수 있습니다.
5. 레이스가 끝나면 결과가 뜨고, 호스트 화면에서 **"🔁 새 레이스 시작"**을 누르면 참가자 명단은 유지된 채 다음 판을 바로 진행할 수 있습니다.

---

## 4. 게임 밸런스 (참고)

- 이동량은 대략 **70% 공룡 능력치 + 30% 랜덤 이벤트**로 계산됩니다.
- 랜덤 이벤트: 🌋 화산(티라노 패닉 / 나머지는 회피 or 피해), 💧 물웅덩이(스피노 버프), 💩 수상한 물체(랩터가 잘 밟음), 그리고 아주 낮은 확률로 ☄️ **운석 낙하** (전원 위치 초기화, 레전드 이벤트)
- 참가자 응원/야유에는 각각 쿨다운(응원 3.5초, 야유 5초)이 있어서 도배는 못 합니다.
- AI 해설위원은 실제 AI 호출이 아니라, 상황(선두/격차/이벤트)에 맞춰 서버가 대사 풀에서 골라 조합하는 방식이에요. 무료로 즉시 동작하고, 반응 속도도 훨씬 빠릅니다.

---

## 5. 로컬에서 미리 테스트해보고 싶다면

```bash
cd dino-derby
npm install
npm start
```
브라우저에서 `http://localhost:3000` (참가자) 과 `http://localhost:3000/host` (호스트)를 각각 열어서 테스트하세요.

---

## 6. 커스터마이징 팁

- 공룡 능력치/이름/성격은 `src/raceEngine.js` 맨 위 `DINO_TEMPLATES` 배열에서 수정 가능합니다.
- 응원/야유 쿨다운 시간은 `src/index.js`의 `CHEER_COOLDOWN_MS`, `BOO_COOLDOWN_MS`에서 조정하세요.
- 트랙 길이나 틱 속도는 `src/raceEngine.js`의 `TRACK_LENGTH`, `TICK_MS`에서 조정 가능합니다.
