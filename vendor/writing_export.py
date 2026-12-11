"""Export a read-only snapshot of writing course statistics, using Python 3."""
import csv
import io
import json
import secrets
import sqlite3
from pathlib import Path


def write_work(archive, db, root, alias, aid):
    """Copy student manuscripts plus structured feedback for the selected assignments."""
    db.row_factory = sqlite3.Row
    totals = {"originals": 0, "missing": 0}
    def original(path, name):
        if path:
            source = Path(path).resolve()
            if root in source.parents and source.is_file():
                entry = name + source.suffix.lower()
                archive.write(source, entry)
                totals["originals"] += 1
                return entry
        totals["missing"] += 1
        return None

    submissions = db.execute("""SELECT s.*, a.title, a.instructions FROM submissions s
        JOIN assignments a ON a.id=s.assignment_id JOIN users u ON u.id=s.user_id
        WHERE u.role='student' AND (? IS NULL OR a.id=?) ORDER BY a.id,s.user_id""", (aid, aid))
    for sub in submissions:
        folder = f"作业原稿/{sub['assignment_id']}/{alias(sub['user_id'])}"
        record = {k:sub[k] for k in ("assignment_id","title","instructions","created","status","score","feedback","published")}
        record["rounds"] = []
        for row in db.execute("SELECT * FROM writing_rounds WHERE submission_id=? ORDER BY round_no", (sub["id"],)):
            item = {k:row[k] for k in ("round_no","created","answer","teacher_score","teacher_feedback","grade_published")}
            for field in ("review_json","assignment_snapshot"):
                item[field] = json.loads(row[field]) if row[field] else None
            item["responses"] = [dict(r) for r in db.execute(
                "SELECT issue_id,decision,reason,updated FROM writing_responses WHERE round_id=?", (row["id"],))]
            item["file"] = original(row["path"], f"{folder}/第{row['round_no']}轮")
            record["rounds"].append(item)
        if not record["rounds"]:
            record["file"] = original(sub["path"], folder + "/提交稿")
            record["ai_review"] = json.loads(sub["ai_json"]) if sub["ai_json"] else None
        archive.writestr(folder + "/写作记录.json", json.dumps(record, ensure_ascii=False, indent=2))
    archive.writestr("原稿导出汇总.json", json.dumps(totals))
    return totals


def populate(archive, db_path):
    aliases = {}

    def alias(uid):
        if uid not in aliases:
            aliases[uid] = secrets.token_hex(8)
        return aliases[uid]

    def table(headers, rows):
        stream = io.StringIO(newline="")
        writer = csv.writer(stream)
        writer.writerow(headers)
        for row in rows:
            writer.writerow(["'" + v if isinstance(v, str) and v.lstrip().startswith(("=", "+", "-", "@")) else v for v in row])
        return stream.getvalue().encode("utf-8-sig")

    db = sqlite3.connect(db_path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        db.execute("BEGIN")
        roster = db.execute("""SELECT m.user_id FROM course_memberships m JOIN users u ON u.id=m.user_id
            WHERE m.course_id='writing' AND m.active=1 AND u.role='student' AND u.deleted_at=''""")
        files = {"选课名单.csv": table(["学生代号"], ([alias(uid)] for uid, in roster))}
        files["作业目录.csv"] = table(["作业ID", "标题", "截止时间"], db.execute("SELECT id,title,deadline FROM assignments"))
        rows = db.execute("SELECT user_id,assignment_id,created,status,score,published FROM submissions")
        files["作业提交.csv"] = table(["学生代号","作业ID","记录时间","状态","教师总分","总分已发布"],
                                     ([alias(uid), *rest] for uid,*rest in rows))
        def rounds():
            for uid, aid, n, date, grade, published, review in db.execute(
                    "SELECT user_id,assignment_id,round_no,created,teacher_score,grade_published,review_json FROM writing_rounds"):
                try:
                    data = json.loads(review or "{}")
                except ValueError:
                    data = {}
                ai = data.get("score") if isinstance(data, dict) else None
                yield alias(uid), aid, n, date, grade, published, ai if isinstance(ai,(int,float)) else None
        files["分轮提交.csv"] = table(["学生代号","作业ID","轮次","提交时间","教师分","分轮成绩已发布","AI建议分"], rounds())
        rows = db.execute("SELECT user_id,started,completed,correct,timeouts FROM practice_runs")
        files["限时练习.csv"] = table(["学生代号","开始Unix时间","完成Unix时间","正确题数","超时题数"],
                                     ([alias(uid), *rest] for uid,*rest in rows))
        for name, content in files.items():
            archive.writestr(name, content)
        write_work(archive, db, (db_path.parent / "files").resolve(), alias, None)
    finally:
        db.close()
