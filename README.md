# Exam Prep Pro — Backend

A curriculum engine that imports a subject's syllabus from an Excel file and serves it through a REST API. This project is at an early stage.

## How it works

1. You log in and upload an Excel file for a subject (for example, Physics).
2. A Python parser reads it with pandas and stores it in SQLite.
3. The API returns the subject's strands.

Data is organised as: subject → strand → competency → learning objective → content.

## Spreadsheet format

| Column | Required | Description |
| --- | --- | --- |
| `Strand` | Yes | Top-level area of the subject |
| `Competency` | Yes | Skill within the strand |
| `Learning_Objective` | No | What the learner should achieve |
| `Content_Type` | No | Kind of content block |
| `Content` | No | The content itself |
| `AO_Level` | No | Assessment objective, such as `AO2` (default `AO1`) |
| `Grade` | No | Grade band (default `9-12`) |

## API

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/login` | JSON body with `username` and `password`; returns a token |
| `POST` | `/api/auth/logout` | Cancels the token (login required) |
| `POST` | `/api/domain/import` | Form upload with `excel_file` and `domain` (login required) |
| `GET` | `/api/curriculum/:domain` | Strands for a subject |

The import accepts one `.xlsx` file of up to 5 MB.

## Accounts and login

There is no public sign-up. Every account can import.

- **First account:** set the `ADMIN_USERNAME` and `ADMIN_PASSWORD` (12–200 characters) environment variables before starting the server.
- **More accounts, or a password reset:** run `node create-user.js <username>` and type the password when asked.

Send the token from the login response as `Authorization: Bearer <token>`. It lasts 8 hours. Five failed logins block further attempts for 15 minutes. Use HTTPS in production.

Accounts are stored in `curriculum.db`, so keep that file on persistent storage.

## Run locally

You need Node.js and Python 3.11 or later, available as `python3`.

```bash
npm install
pip install pandas openpyxl
node server.js
```

The server runs on `http://localhost:3000`, or the port set in `PORT`.

## Built with

Node.js · Express · Python · pandas · SQLite · Docker

## Licence

MIT: see LICENSE.
