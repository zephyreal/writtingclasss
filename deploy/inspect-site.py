#!/usr/bin/env python3
"""Read-only teaching-site inventory. Uses directory entries and stat only."""
import argparse
from collections import Counter
import os
from pathlib import Path
import re
import stat


MIB = 1024 ** 2
PARENTS = ('opt', 'srv', 'var/www', 'var/www/html', 'var/lib', 'var/log', 'var/log/nginx',
           'root', 'etc/systemd/system',
           'etc/nginx/conf.d', 'etc/nginx/sites-available', 'etc/nginx/sites-enabled')
SITE = r'(?:writing-class|writtingclasss|course-backups|course-arena|alarm-server|aizzh(?:\.cn)?|(?:course-|site-|writing-class-)?monitoring)'
ENTRY = re.compile(SITE + r'(?:-worker)?(?:\.service(?:\.d)?|\.conf|(?:\.(?:access|error))?\.log(?:\.\d+)?(?:\.gz)?)?'
                   r'|writing-(?:class-v[\d.]+|stats-\d{8}-\d{6})\.zip')
KNOWN = re.compile(r'(?:static|deploy|course_assets|vendor|gp_mpc_racing|plc_lab|arena|english-asr|'
                   r'files|writing-preview|\.venv|course\.db(?:-wal|-shm)?|vehicle-racing\.conf|'
                   r'override\.conf|monitoring(?:\.(?:py|js|css|html|conf))?|'
                   r'before-writing-four-rounds-\d{8}-\d{6}\.tar\.gz)')


def is_link(info):
    return stat.S_ISLNK(info.st_mode) or bool(getattr(info, 'st_file_attributes', 0) & 0x400)


def safe_dir(path):
    for part in (*reversed(path.parents), path):
        info = part.lstat()
        if is_link(info) or not stat.S_ISDIR(info.st_mode):
            return False
    return True


def kind(path):
    if path.name.startswith('course.db') or path.suffix in ('.db', '.sqlite', '.sqlite3'):
        return '数据库及日志，保留'
    if 'files' in path.parts or 'arena-baselines' in path.parts:
        return '上传或课程资料，保留'
    if 'writing-preview' in path.parts:
        return '预览缓存，先核对数据库引用'
    if 'course-backups' in path.parts or path.name.endswith(('.tar.gz', '.zip', '.bak')):
        return '备份或压缩包，先核对恢复用途'
    if '.venv' in path.parts or 'english-asr' in path.parts or path.suffix in ('.onnx', '.bin'):
        return '运行依赖或模型，先核对用途'
    if '.log' in path.name:
        return '日志，先核对轮转策略'
    return '其他，需核实用途'


def inspect(root, threshold):
    totals = Counter()
    large, hints, seen = [], set(), set()
    skipped = 0

    def scan(path, label, group):
        nonlocal skipped
        try:
            info = path.lstat()
            if is_link(info):
                if label and group.startswith('/etc/'):
                    hints.add(label + '（链接，未跟随）')
                return
            if label and (group.startswith('/etc/') or 'monitoring' in path.name
                          or path.name in ('gp_mpc_racing', 'plc_lab', 'arena', 'english-asr')):
                hints.add(label)
            if stat.S_ISDIR(info.st_mode):
                for child in path.iterdir():
                    sub = label + '/' + child.name if label and KNOWN.fullmatch(child.name) else ''
                    scan(child, sub, group)
            elif stat.S_ISREG(info.st_mode):
                key = (info.st_dev, info.st_ino)
                if info.st_nlink > 1 and info.st_ino:
                    if key in seen:
                        return
                    seen.add(key)
                size = info.st_size
                used = info.st_blocks * 512 if hasattr(info, 'st_blocks') else size
                totals[group] += used
                if max(size, used) >= threshold:
                    location = label or f'{group}/[已隐藏，设备 {key[0]} inode {key[1]}]'
                    large.append((size, used, location, kind(path)))
        except OSError:
            skipped += 1

    for parent in PARENTS:
        folder = root / parent
        try:
            if not safe_dir(folder):
                continue
            for item in folder.iterdir():
                if ENTRY.fullmatch(item.name):
                    group = '/' + parent + '/' + item.name
                    scan(item, group, group)
        except FileNotFoundError:
            continue
        except OSError:
            skipped += 1

    print('教学站目录占用（MiB，硬链接只计一次）')
    for group, size in totals.most_common():
        print(f'{size/MIB:10.1f}  {group}')
    print('部署线索（仅名称，不代表服务正在运行）')
    print('\n'.join(sorted(hints)) or '未发现已知扩展或配置名称')
    print(f'大文件（≥ {threshold/MIB:g} MiB，逻辑大小 / 磁盘占用）')
    for size, used, location, category in sorted(large, reverse=True):
        mark = '【约 1.2 GB】' if any(1.1e9 <= n <= 1.3 * 1024**3 for n in (size, used)) else ''
        print(f'{mark}{size/MIB:.1f} / {used/MIB:.1f} MiB  {category}  {location}')
    print(f'共 {len(large)} 个大文件，{skipped} 项无法访问。仅检查已知教学站路径，未读取文件内容或删除文件。')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='只读检查教学站磁盘占用及部署线索')
    parser.add_argument('--root', type=Path, default=Path('/'), help='服务器根目录或离线文件树')
    parser.add_argument('--min-mib', type=int, default=100, help='大文件阈值，默认 100 MiB')
    args = parser.parse_args()
    root = args.root.absolute()
    try:
        valid = safe_dir(root)
    except OSError:
        valid = False
    if not valid or args.min_mib < 0:
        parser.error('根目录必须可访问且不含链接，阈值须非负')
    inspect(root, args.min_mib * MIB)
