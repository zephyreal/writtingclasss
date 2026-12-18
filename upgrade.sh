#!/usr/bin/env bash
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then echo '请在root终端执行'; exit 1; fi
cd "$(dirname "$0")"
UPDATE_SOURCE="$PWD"
if [ ! -f /opt/writing-class/app.py ] || [ ! -d /opt/writing-class/.venv ]; then echo '未找到旧版安装，请先完成初次安装'; exit 1; fi
/opt/writing-class/.venv/bin/python -m py_compile "$UPDATE_SOURCE/design_arena.py" "$UPDATE_SOURCE/arena_engine.py" "$UPDATE_SOURCE/writing_studio.py" "$UPDATE_SOURCE/writing_scores.py" "$UPDATE_SOURCE/course_access.py" "$UPDATE_SOURCE/adaptive_practice.py" "$UPDATE_SOURCE/practice_bank.py" "$UPDATE_SOURCE/writing_workflow.py" "$UPDATE_SOURCE/writing_slides.py" "$UPDATE_SOURCE/app.py" "$UPDATE_SOURCE/review_pipeline.py" "$UPDATE_SOURCE/paper_queue.py" "$UPDATE_SOURCE/english_course.py" "$UPDATE_SOURCE/english_speech.py"
echo '正在安装Word分页和PDF图像处理组件，首次安装可能需要数分钟'
apt-get update
apt-get install -y --no-install-recommends libreoffice-writer fonts-noto-cjk
/opt/writing-class/.venv/bin/pip install -r "$UPDATE_SOURCE/requirements.txt"
install -d -m 700 /root/course-backups
UPDATE_BACKUP="/root/course-backups/before-writing-four-rounds-$(date +%Y%m%d-%H%M%S).tar.gz"
systemctl stop writing-class
trap 'systemctl start writing-class || true' EXIT
backup_paths=(opt/writing-class/app.py opt/writing-class/seed.py opt/writing-class/manage.py opt/writing-class/static opt/writing-class/requirements.txt var/lib/writing-class)
if [ -f /opt/writing-class/review_pipeline.py ]; then backup_paths+=(opt/writing-class/review_pipeline.py); fi
if [ -d /opt/writing-class/course_assets ]; then backup_paths+=(opt/writing-class/course_assets); fi
for optional in gp_mpc_racing plc_lab arena design_arena.py arena_engine.py writing_studio.py writing_scores.py course_access.py adaptive_practice.py practice_bank.py question_bank writing_workflow.py writing_slides.py paper_queue.py english_course.py english_speech.py vendor; do
    if [ -e "/opt/writing-class/$optional" ]; then backup_paths+=("opt/writing-class/$optional"); fi
done
tar -czf "$UPDATE_BACKUP" -C / "${backup_paths[@]}"
chmod 600 "$UPDATE_BACKUP"
cp "$UPDATE_SOURCE/design_arena.py" "$UPDATE_SOURCE/arena_engine.py" "$UPDATE_SOURCE/writing_studio.py" "$UPDATE_SOURCE/writing_scores.py" "$UPDATE_SOURCE/course_access.py" "$UPDATE_SOURCE/adaptive_practice.py" "$UPDATE_SOURCE/practice_bank.py" "$UPDATE_SOURCE/writing_workflow.py" "$UPDATE_SOURCE/writing_slides.py" "$UPDATE_SOURCE/app.py" "$UPDATE_SOURCE/review_pipeline.py" "$UPDATE_SOURCE/paper_queue.py" "$UPDATE_SOURCE/english_course.py" "$UPDATE_SOURCE/english_speech.py" "$UPDATE_SOURCE/seed.py" "$UPDATE_SOURCE/requirements.txt" /opt/writing-class/
install -d -m 755 /opt/writing-class/question_bank
cp -r "$UPDATE_SOURCE/question_bank/." /opt/writing-class/question_bank/
install -d -m 755 /opt/writing-class/vendor
cp -r "$UPDATE_SOURCE/vendor/." /opt/writing-class/vendor/
install -d /opt/writing-class/arena
cp -r "$UPDATE_SOURCE/arena/." /opt/writing-class/arena/
# Older PLC installers appended one minified rule block to the platform CSS.
# Keep it with the optional extension before copying the platform stylesheet.
static_dir=/opt/writing-class/static
if [ -f /opt/writing-class/plc_lab/api.py ] && [ -f "$static_dir/plc-lab.js" ] &&
   [ ! -e "$static_dir/plc-lab.css" ] && grep -q '^\.plc-intro{' "$static_dir/style.css"; then
    grep '^\.plc-intro{' "$static_dir/style.css" > "$static_dir/plc-lab.css"
    chmod 644 "$static_dir/plc-lab.css"
fi
cp -r "$UPDATE_SOURCE/static/." /opt/writing-class/static/
install -d -m 755 /opt/writing-class/course_assets
cp -r "$UPDATE_SOURCE/course_assets/." /opt/writing-class/course_assets/
cd /opt/writing-class
if ! runuser -u writingclass -- env DATA_DIR=/var/lib/writing-class TZ=Asia/Shanghai .venv/bin/python -c 'import importlib; from pathlib import Path; importlib.import_module("gp_mpc_racing.integrated" if Path("gp_mpc_racing/integrated.py").is_file() else "app"); print("数据库升级完成，已有账号、课件、作业和成绩已保留")'; then
    echo '迁移失败，恢复升级前代码和数据'
    tar -xzf "$UPDATE_BACKUP" -C /
    exit 1
fi
systemctl start writing-class
for attempt in 1 2 3 4 5 6 7 8; do
    if curl -fsS http://127.0.0.1:8000/healthz; then
        if [ -f /opt/writing-class/plc_lab/api.py ] && [ -f "$static_dir/plc-lab.js" ]; then
            if ! /opt/writing-class/.venv/bin/python - <<'PY_PLC'
from pathlib import Path
import urllib.request, urllib.error
base='http://127.0.0.1:8000'
with urllib.request.urlopen(base+'/',timeout=5) as r: home=r.read().decode()
assert '/static/plc-lab.js' in home, 'PLC 导航未加载'
if Path('static/plc-lab.css').is_file():
    assert '/static/plc-lab.css' in home, 'PLC 样式未加载'
try:
    urllib.request.urlopen(base+'/api/plc/runs',timeout=5)
except urllib.error.HTTPError as e:
    assert e.code==401, 'PLC 未登录访问返回异常'
else:
    raise RuntimeError('PLC 接口应要求用户登录')
PY_PLC
            then
                echo 'PLC 模块检查失败，本次升级不能判为成功'
                break
            fi
        fi
        if [ -f /opt/writing-class/gp_mpc_racing/integrated.py ]; then
            if ! /opt/writing-class/.venv/bin/python - <<'PY_CHECK'
import urllib.request
base='http://127.0.0.1:8000'
with urllib.request.urlopen(base+'/',timeout=5) as r: home=r.read().decode()
assert '/courses/design/vehicle/entry.js' in home, '无人车导航未加载，请检查vehicle-racing.conf启动配置'
with urllib.request.urlopen(base+'/courses/design/vehicle/entry.js',timeout=5) as r: script=r.read().decode()
assert 'views.vehicle' in script, '无人车导航脚本不可用'
print('无人车导航与登录前脚本检查通过')
PY_CHECK
            then
                echo '无人车模块检查失败，本次升级不能判为成功'
                break
            fi
        fi
        echo; echo '课程平台升级成功，请Ctrl+F5刷新。教师账号和密码不变。'
        echo "升级前备份：$UPDATE_BACKUP"
        trap - EXIT
        exit 0
    fi
    sleep 1
done
echo '启动检查失败，自动恢复升级前版本'
systemctl stop writing-class
tar -xzf "$UPDATE_BACKUP" -C /
systemctl start writing-class
exit 1
