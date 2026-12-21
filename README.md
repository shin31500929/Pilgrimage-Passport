# Pilgrimage Passport

**御朱印とともに、参拝の軌跡を記録する。**

Pilgrimage Passportは、神社や寺院への参拝記録と御朱印を管理するための個人向けWebアプリケーションです。

訪れた神社・寺院の情報、参拝日、いただいた御朱印を記録し、地図や検索機能を通じて過去の参拝履歴を振り返ることができます。

自分だけの御朱印帳として、これまでの参拝の軌跡を一元管理することを目的としています。

## Features

### 1. 御朱印の記録
- 御朱印の写真を保存（可能な限り背景を削りスキャンしたデジタル御朱印のような画像を保存したいです）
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
| Map API | [Leaflet](https://leafletjs.com/) ＋ OpenStreetMap（実装予定） |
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
npx supabase db push

# ローカル（Docker）で動かす場合
npx supabase start   # 表示された API_URL と PUBLISHABLE_KEY を .env.local に設定
```

メール確認を有効にしている場合は、Supabase の Authentication > URL Configuration で Site URL（例：`http://localhost:3000`）を設定してください。確認メールのリンクは `/auth/confirm` に戻ってきます。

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
│   │   │   ├── shrines/          # 寺社の一覧・登録・詳細・編集、寺社ごとの御朱印追加
│   │   │   ├── visits/           # 参拝記録の一覧・編集（参拝日の変更）
│   │   │   └── goshuin/          # 御朱印の一覧（ギャラリー）・詳細・編集
│   │   ├── login/                # ログイン・新規登録
│   │   └── auth/confirm/         # 確認メールからの戻り先
│   ├── components/               # 共通UI
│   ├── lib/
│   │   ├── supabase/             # Supabase クライアント（サーバー用・proxy 用）
│   │   └── database.types.ts     # テーブルの型
│   └── proxy.ts                  # セッション更新と未ログイン時のリダイレクト
├── supabase/
│   ├── config.jsonc              # ローカル Supabase の設定
│   └── migrations/               # テーブル定義（寺社・参拝記録・御朱印）と写真用バケット
└── README.md
```

### データモデル

- **shrines（寺社）**：名称、種別（神社／寺院／その他）、都道府県、住所、緯度・経度、Webサイト、メモ
- **visits（参拝記録）**：寺社、参拝日（後から変更可）、メモ。1つの寺社に何度でも記録できます
- **goshuin（御朱印）**：寺社、参拝記録（任意）、いただいた日、メモ、写真とサムネイルの保存場所

### 御朱印の写真の保存方法

- 写真は Supabase Storage の非公開バケット `goshuin` に `<ユーザーID>/<御朱印ID>.jpg`（一覧用は `_thumb.jpg`）として保存します。Storage のポリシーで、自分のフォルダ以外は読み書きできません。
- 表示するときはサーバーで1時間有効な一時URL（署名付きURL）を発行します。
- アップロード前にブラウザで長辺2560px（サムネイルは640px）の JPEG に縮小します。容量を抑えるとともに、位置情報などの EXIF も取り除かれます。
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
