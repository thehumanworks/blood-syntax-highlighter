"""Exercise Node's real terminal detection and write-error handling on Unix."""

import os
import subprocess
import sys
import tempfile
import tty


def invoke(output, args=(), **overrides):
    env = os.environ.copy()
    for name in ("NO_COLOR", "FORCE_COLOR", "CLICOLOR", "CLICOLOR_FORCE", "COLORTERM"):
        env.pop(name, None)
    env["TERM"] = "xterm"
    env.update(overrides)
    return subprocess.run(
        [*sys.argv[1:], *args],
        input=b"pub fn f() {}\r\n",
        env=env,
        stdout=output,
        stderr=subprocess.PIPE,
        timeout=15,
    )


def tty_case(expect_color, args=(), *, rgb=False, **env):
    master, slave = os.openpty()
    try:
        # The default line discipline converts LF into CRLF on output.
        tty.setraw(slave)
        child = invoke(slave, args, **env)
        child.check_returncode()
        os.set_blocking(master, False)
        data = os.read(master, 1024)
        red = b"\033[38;2;220;31;58m" if rgb else b"\033[31m"
        correct = data.startswith(red + b"pub\033[0m") if expect_color else b"\033" not in data
        if rgb and expect_color:
            name = b"10;10;10" if "--palette=light" in args else b"255;255;255"
            correct &= b"\033[38;2;" + name + b"mf\033[0m" in data
        if child.stderr or not correct or not data.endswith(b"\r\n"):
            raise AssertionError((args, env, data, child.stderr))
    finally:
        os.close(master)
        os.close(slave)


tty_case(True)
tty_case(True, NO_COLOR="")
tty_case(False, NO_COLOR="0", FORCE_COLOR="1")
tty_case(False, CLICOLOR="0")
tty_case(False, TERM="dumb")
tty_case(True, TERM="dumb", CLICOLOR_FORCE="1")
tty_case(True, ["--color", "always"], NO_COLOR="1")
tty_case(False, ["--no-color"], FORCE_COLOR="1")
tty_case(True, rgb=True, COLORTERM="truecolor")
tty_case(True, rgb=True, COLORTERM="24bit")
tty_case(True, ["--palette=ansi16"], COLORTERM="truecolor")
tty_case(True, ["--palette=light"], rgb=True, COLORTERM="truecolor")
tty_case(False, ["--palette=truecolor"], NO_COLOR="1")

with tempfile.TemporaryDirectory() as directory:
    # A lossy argv decode must never silently select this valid sibling.
    encoded = os.fsencode(directory) + b"/"
    real = encoded + "\ufffd.blood".encode()
    with open(real, "wb") as file:
        file.write(b"pub fn sibling() {}")
    for argument in (real, encoded + b"\x80.blood"):
        result = invoke(subprocess.PIPE, [argument])
        if result.returncode != 1 or result.stdout or b"stdin" not in result.stderr:
            raise AssertionError(result)
    with open(real, "rb") as file:
        via_stdin = subprocess.run(
            [*sys.argv[1:], "--no-color"], stdin=file, capture_output=True, timeout=15, check=True
        )
        if via_stdin.stdout != b"pub fn sibling() {}" or via_stdin.stderr:
            raise AssertionError(via_stdin)

reader, writer = os.pipe()
os.close(reader)
try:
    broken_pipe = invoke(writer)
    broken_pipe.check_returncode()
    if broken_pipe.stderr:
        raise AssertionError(broken_pipe.stderr)
finally:
    os.close(writer)

if os.path.exists("/dev/full"):
    with open("/dev/full", "wb") as full:
        disk_error = invoke(full)
        if disk_error.returncode != 1 or b"Cannot write" not in disk_error.stderr:
            raise AssertionError(disk_error)
