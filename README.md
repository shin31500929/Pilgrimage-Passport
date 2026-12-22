# Pilgrimage Passport

**御朱印とともに、参拝の軌跡を記録する。**

Pilgrimage Passportは、神社や寺院への参拝記録と御朱印を管理するための個人向けWebアプリケーションです。

訪れた神社・寺院の情報、参拝日、いただいた御朱印を記録し、地図や検索機能を通じて過去の参拝履歴を振り返ることができます。

自分だけの御朱印帳として、これまでの参拝の軌跡を一元管理することを目的としています。

## Features

### 1. 御朱印の記録
- 御朱印の写真を保存（背景を削り、傾きを直して、スキャンしたような画像にして保存）
- 御朱印に関する情報を記録
- 過去にいただいた御朱印を一覧で確認

### 2. 参拝履歴の管理
- 参拝した神社・寺院を記録
- 参拝日を保存（後から変更可能にします）
- 寺社ごとの参拝履歴を確認

### 3. 地図表示
- 参拝した神社・寺院を地図上に表示
- 訪問した場所を視覚的に確認
- これまでの参拝の軌跡を振り返る
- 参拝していない神社・寺院も表示
- フィルターをかけられるようにする

### 4. 寺社情報
- 神社・寺院の名称や所在地を管理
- 寺社ごとの情報を確認
- 参拝先の情報を記録

### 5. 検索機能
- 神社・寺院の名称から検索
- 保存した参拝記録を検索
- 過去の御朱印や参拝履歴を探す

## Tech Stack

| Category | Technology |
|---|---|
| Frontend | [Next.js](https://nextjs.org/) 16（App Router / Server Actions）、React 19、TypeScript、Tailwind CSS 4 |
| Backend | Next.js Server Actions ＋ [Supabase](https://supabase.com/)（認証・API） |
| Database | Supabase（PostgreSQL、Row Level Security で自分のデータだけを読み書き） |
| Image Storage | Supabase Storage（御朱印の写真。非公開バケット `goshuin` に本人のフォルダごとに保存） |
| Map API | [Leaflet](https://leafletjs.com/) ＋ [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（淡色地図） |
| Infrastructure | Vercel（Next.js）＋ Supabase（予定） |

## Getting Started

### Prerequisites

- Node.js 20.9 以上
- Supabase プロジェクト（[supabase.com](https://supabase.com/) で無料作成）、またはローカル開発用に Docker

### Installation

```bash
git clone <repository-url>
cd Pilgrimage-Passport
npm install
cp .env.example .env.local
```

`.env.local` に Supabase の URL と Publishable key を設定します（Supabase ダッシュボードの Project Settings > API Keys）。

### データベースの準備

`supabase/migrations/` のSQLをデータベースに適用します。

```bash
# Supabase のクラウドプロジェクトに適用する場合
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote

# ローカル（Docker）で動かす場合
npx supabase start   # 表示された API_URL と PUBLISHABLE_KEY を .env.local に設定
```

メール確認を有効にしている場合は、Supabase の Authentication > URL Configuration で Site URL（例：`http://localhost:3000`）を設定してください。確認メールのリンクは `/auth/confirm` に戻ってきます。

### 寺社データ（寺社マスタ）の取り込み

全国の神社・寺院は最初からデータとして持っています（ユーザーが登録する必要はありません）。マイグレーションを適用したあと、次の手順で作成・取り込みます。

```bash
node scripts/shrine-data/download.mjs     # 元データをダウンロード（約400MB、.shrine-data/ に保存）
node scripts/shrine-data/fetch-osm.mjs    # 任意：OpenStreetMap の寺社を取得（位置が正確になる）
node scripts/shrine-data/build.mjs        # 照合して .shrine-data/shrines.ndjson を作成（数分）
SUPABASE_URL=https://<project-ref>.supabase.co SUPABASE_SECRET_KEY=<secret key> \
  node scripts/shrine-data/import.mjs     # Supabase に取り込み（何度実行してもよい）
```

- Secret key は Supabase ダッシュボードの Project Settings > API Keys にあります。寺社マスタを書き込むためだけに使い、`.env.local` には入れません。ローカルでは `npx supabase status` の SECRET_KEY を使います。
- データの出典（いずれも出典を表示すれば加工・利用できます。地図と寺社ページに表示しています）
  - 名称・所在地：[国税庁法人番号公表サイト](https://www.houjin-bangou.nta.go.jp/)の全件データから、名称が神社・寺院らしい宗教法人（約15万件）を抽出
  - 位置：所在地を[国土交通省 位置参照情報](https://nlftp.mlit.go.jp/isj/)（街区・大字町丁目）と照合して算出。番地まで一致したもの約49%、町丁目・大字まで約49%で、町丁目どまりのものは数百m〜数kmずれることがあります
  - 位置・Webサイト・Wikipedia など（任意）：[OpenStreetMap](https://www.openstreetmap.org/copyright)（ODbL、© OpenStreetMap contributors）。名称と距離で照合して上書きし、法人番号データにない寺社は追加します
- 神社庁や各宗派の資料はサイトごとに転載条件が異なるため取り込まず、寺社ページから検索できるようにしています。

### 起動

```bash
npm run dev
```

http://localhost:3000 を開き、メールアドレスとパスワードで新規登録してから使います。

## Project Structure

```text
Pilgrimage-Passport/
├── src/
│   ├── app/
│   │   ├── (app)/                # ログインが必要な画面
│   │   │   ├── map/              # 地図（寺社のピン表示・フィルター）
│   │   │   ├── shrines/          # 寺社の検索・詳細（既存情報と自分のメモ）、寺社ごとの御朱印追加
│   │   │   │                     # データにない寺社は自分で追加・編集もできる
│   │   │   ├── visits/           # 参拝記録の一覧・編集（参拝日の変更）
│   │   │   └── goshuin/          # 御朱印の一覧（ギャラリー）・詳細・編集
│   │   ├── api/shrines/in-bounds # 地図の表示範囲の寺社を返す API
│   │   ├── login/                # ログイン・新規登録
│   │   └── auth/confirm/         # 確認メールからの戻り先
│   ├── components/               # 共通UI
│   ├── lib/
│   │   ├── supabase/             # Supabase クライアント（サーバー用・proxy 用）
│   │   └── database.types.ts     # テーブルの型
│   └── proxy.ts                  # セッション更新と未ログイン時のリダイレクト
├── supabase/
│   ├── config.jsonc              # ローカル Supabase の設定
│   └── migrations/               # テーブル定義（寺社・参拝記録・御朱印・メモ）と写真用バケット
├── scripts/shrine-data/          # 寺社マスタの作成・取り込みスクリプト
└── README.md
```

### データモデル

- **shrines（寺社）**：全員共通の寺社マスタ（`user_id` が空）と、ユーザーが自分で追加した寺社。名称・ふりがな、種別（神社／寺院／その他）、所在地、緯度・経度と位置の精度、Webサイト、法人番号、OSM の ID など。寺社マスタは全員が読めて、書き換えは取り込みスクリプトだけ
- **shrine_notes（寺社ごとのメモ）**：ユーザーごと・寺社ごとに1件の自分だけのメモ
- **visits（参拝記録）**：寺社、参拝日（後から変更可）、メモ。1つの寺社に何度でも記録できます
- **goshuin（御朱印）**：寺社、参拝記録（任意）、いただいた日、メモ、表示する画像・サムネイル・元の写真の保存場所

### 地図のフィルターと検索

- 地図は、種別（神社／寺院）、参拝済み・未参拝、都道府県でしぼり込めます。全国表示では自分が参拝した寺社だけを表示し、拡大するか都道府県を選ぶと未参拝の寺社も表示します（一度に最大3,000件）。
- 寺社は名称・ふりがな・所在地から、参拝記録と御朱印は寺社名・所在地・メモ・日付から探せます。空白で区切るとすべての語を含むものを探します。
- 全角・半角、カタカナ・ひらがな、「ヶ」と「ケ」の違いは区別しません。変換はデータベースの `normalize_search_text` と `src/lib/search.ts` の両方にあるので、変えるときは両方をそろえてください。

### 御朱印の写真の保存方法

- 写真は Supabase Storage の非公開バケット `goshuin` に `<ユーザーID>/<御朱印ID>.jpg`（一覧用は `_thumb.jpg`）として保存します。Storage のポリシーで、自分のフォルダ以外は読み書きできません。
- 表示するときはサーバーで1時間有効な一時URL（署名付きURL）を発行します。
- アップロード前にブラウザで紙の部分を切り抜いて傾きを直し、影を取って紙を白くした「スキャン風」の画像にします。四隅は自動で見つけ、手で直すこともできます。向き（縦・横）は90度ずつ回して直せます。処理はすべて端末内（`src/lib/scan.ts`）で、写真を外部のサービスには送りません。
- 元の写真も `<御朱印ID>_original.jpg` として残すので、御朱印のページから切り抜きをやり直したり、元の写真に戻したりできます。色を変えない「切り抜きだけ」と「写真のまま」も選べます。やり直した画像の保存先は `<御朱印ID>_<ランダムな文字列>.jpg` です。
- 容量を抑えるため、仕上がりは長辺2048px、元の写真は2560px、サムネイルは640pxに縮小し、WebP（Safari など書き出せないブラウザでは JPEG）で1枚1MB以下に圧縮します。このとき位置情報などの EXIF も取り除かれます。
- 御朱印や寺社を削除すると、写真ファイルも一緒に削除します。参拝記録を削除した場合は、御朱印は残り紐付けだけが外れます。

## Target

- 個人で御朱印を収集している人
- 参拝した神社・寺院の履歴を残したい人
- 御朱印と参拝場所をまとめて管理したい人

## Purpose

御朱印は、神社や寺院を訪れた証であると同時に、その場所を訪れた思い出でもあります。

しかし、御朱印が増えるにつれて、いつ、どこを訪れたのかを振り返ることが難しくなります。

Pilgrimage Passportでは、御朱印・参拝日・寺社情報をまとめて記録し、地図と検索機能によって自分の参拝の軌跡を可視化します。

単なる御朱印の保管場所ではなく、これまでの参拝の記録を振り返ることができる、自分だけのデジタル御朱印帳を目指します。

## License

TBD
