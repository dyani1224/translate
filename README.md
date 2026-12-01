# 나만의 번역기

웹소설 주소나 원문을 붙여넣으면 Gemini로 한국어로 번역해 주는 개인용 번역기입니다.
API 키와 번역 기록은 사용하는 브라우저에만 저장됩니다.

## 내 컴퓨터에서 실행

```
npm install
npm run dev
```

## GitHub + Vercel로 배포

1. 이 폴더 전체를 GitHub 새 저장소에 올립니다. (`node_modules`, `dist`는 올리지 않습니다. `.gitignore`가 처리합니다.)
2. https://vercel.com 에 GitHub 계정으로 로그인합니다.
3. Add New → Project → 방금 올린 저장소를 Import 합니다.
4. 설정은 바꾸지 않고 Deploy 를 누릅니다. (Framework: Vite 로 자동 인식)
5. 주어진 `https://....vercel.app` 주소로 접속해 기본 설정에 Gemini API 키를 입력합니다.

`api/` 폴더의 두 파일(`fetch`, `gt`)이 Vercel 서버 함수로 동작하며, 번역할 페이지를 대신 가져오는 역할만 합니다.
나만 쓰려면 Vercel 프로젝트 Settings → Deployment Protection 에서 접근 제한을 켜세요.
