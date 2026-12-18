"""Run with python3 test_site_inspect.py. Uses temporary fixtures only."""
import contextlib
import io
import os
import runpy
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch


SCRIPT = Path(__file__).parent / 'deploy' / 'inspect-site.py'


def report(root, *options):
    return subprocess.run([sys.executable, '-X', 'utf8', str(SCRIPT), '--root', str(root), *options],
                          capture_output=True, text=True, encoding='utf-8')


class InventoryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_inventory_redacts_data_and_does_not_modify_files(self):
        tmp_path = self.root
        files = ['opt/writing-class/static/monitoring.js', 'opt/writing-class/gp_mpc_racing/app.py',
                 'var/lib/writing-class/files/PRIVATE_NAME.docx', 'var/lib/writing-class/course.db',
                 'var/lib/writing-class/ai.json', 'root/course-backups/before-writing-four-rounds-20261217-101455.tar.gz',
                 'etc/systemd/system/monitoring.service', 'etc/nginx/conf.d/aizzh.cn.conf',
                 'opt/unrelated/monitoring.js']
        for name in files:
            file = tmp_path / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(b'SECRET_CONTENT')
        result = report(tmp_path, '--min-mib', '0')
        assert result.returncode == 0, result.stderr
        assert all(name in result.stdout for name in (files[0], 'gp_mpc_racing', *files[5:8], '数据库', '上传'))
        assert not any(name in result.stdout for name in ('PRIVATE_NAME', 'SECRET_CONTENT', 'ai.json', 'unrelated'))
        assert all((tmp_path / name).read_bytes() == b'SECRET_CONTENT' for name in files)


    def test_large_sparse_file_and_hardlink_count_once(self):
        tmp_path = self.root
        folder = tmp_path / 'opt' / 'monitoring'
        folder.mkdir(parents=True)
        file = folder / 'PRIVATE_NAME.log'
        file.write_bytes(b'x')
        (folder / 'other.log').write_bytes(b'x')
        inspect = runpy.run_path(str(SCRIPT))['inspect']
        original = Path.lstat

        def fake_size(path):
            if path.parent == folder:
                return SimpleNamespace(st_size=1_200_000_000, st_blocks=8, st_ino=10,
                                       st_mode=0o100600, st_dev=1, st_nlink=2)
            return original(path)

        with patch.object(Path, 'lstat', fake_size), contextlib.redirect_stdout(io.StringIO()) as stream:
            inspect(tmp_path, 100 * 1024 ** 2)
        output = stream.getvalue()
        assert output.count('【约 1.2 GB】') == 1 and '日志' in output
        assert 'PRIVATE_NAME' not in output and file.stat().st_size == 1


    def test_symlinks_are_not_traversed(self):
        tmp_path = self.root
        folder = tmp_path / 'opt' / 'writing-class'
        folder.mkdir(parents=True)
        link = folder / 'monitoring'
        if os.name != 'nt':
            other = tmp_path / 'outside'
            other.mkdir()
            (other / 'course.db').write_bytes(b'x')
            link.symlink_to(other, target_is_directory=True)
            (folder / 'file').symlink_to(other / 'course.db')
            assert '共 0 个大文件' in report(tmp_path, '--min-mib', '0').stdout
            assert report(link).returncode != 0
            return
        # Windows runners may not be allowed to create symlinks. Simulate a junction.
        link.mkdir()
        (link / 'course.db').write_bytes(b'x')
        module = runpy.run_path(str(SCRIPT))
        original = Path.lstat
        junction = SimpleNamespace(st_mode=0o040700, st_file_attributes=0x400)
        with patch.object(Path, 'lstat', lambda path: junction if path == link else original(path)):
            assert not module['safe_dir'](link)
            with contextlib.redirect_stdout(io.StringIO()) as stream:
                module['inspect'](tmp_path, 0)
            assert '共 0 个大文件' in stream.getvalue()


if __name__ == '__main__':
    unittest.main()
