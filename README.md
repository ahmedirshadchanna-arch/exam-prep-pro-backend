# Exam Prep Pro — Backend

A curriculum engine that imports a subject's syllabus from an Excel file and serves it through a REST API. This project is at an early stage.

## How it works

1. You upload an Excel file for a subject (for example, Physics).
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
| `POST` | `/api/domain/import` | Form upload with `excel_file` and `domain` |
| `GET` | `/api/curriculum/:domain` | Strands for a subject |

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
