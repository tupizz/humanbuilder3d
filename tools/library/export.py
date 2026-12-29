#!/usr/bin/env python3
"""Builds the repository that goes public, from one commit of this one. It sends nothing.

    PRIVATE_EMAIL=... PUBLIC_EMAIL=... python3 tools/library/export.py <commit> <folder of the public repository> [tag ...]
    PRIVATE_EMAIL=... PUBLIC_EMAIL=... python3 tools/library/export.py --check <folder of the public repository>

The public repository gets the branch `main`, which is the history of the commit, and the tags named, and nothing else.
Four things change on the way: the private address becomes the public one, the folder out/ is left out of every commit,
the files in SWAPPED give way to a later version of themselves, and in messages a path of this computer becomes the name of its last folder.
The same history always gives the same commits, so a later export only adds to an earlier one and is pushed without force.

Everything is made in a temporary folder and searched there. If the search finds something, the public repository is not touched
and the command ends with 1. It says where the thing is and never what it is. It cannot see inside compressed files.
"""
import os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

HOME = os.path.expanduser('~')
KEYS = re.compile(
    rb'gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20}|npm_[A-Za-z0-9]{36}|sk-[A-Za-z0-9_-]{20,}|[sr]k_live_[A-Za-z0-9]{16,}|(?:AKIA|ASIA)[0-9A-Z]{16}'
    rb'|AIza[0-9A-Za-z_-]{35}|xox[abprs]-[A-Za-z0-9-]{10,}|hf_[A-Za-z0-9]{30,}|vcp_[A-Za-z0-9]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{20,}\.eyJ')
NAMED = re.compile(rb'(?i)(?:api[_-]?key|secret|passw(?:or)?d|access[_-]?token|auth[_-]?token)["\']?\s*[:=]\s*["\'][A-Za-z0-9_/+.-]{16,}["\']')
RECORDING = re.compile(rb'(?i)SUBJ?\d+[^\n/]{0,40}\.c3d')
# How lively each recorded person was, to two places, could tell which pieces are from the same one, and they may ask to be taken out.
FINE = re.compile(rb'"lively"\s*:\s*\d*\.\d')
# An old version of src/life/waits.json with those numbers, and the later one that says it in three levels.
SWAPPED = {b'56e9157dc85242368a40d9fe508bbb14165159b2': b'65cb10261e40cf73c71c2b58caa3569aedfdf4bd'}
# A path in the home folder, as git writes it when a branch is merged from another folder.
PLACE = re.compile(re.escape(HOME.encode()) + rb'(?![\w.-])[^\s\'"`()<>,;:]*', re.I)
PEOPLE = (b'author ', b'committer ', b'tagger ')


def git(repo, *args, **more):
    return subprocess.run(['git', '-C', str(repo), *args], check=True, stdout=subprocess.PIPE, **more).stdout


def outside(path):
    return path.lstrip(b'"').startswith(b'out/')


def placeless(words):
    """A message without the paths of this computer: each becomes its last folder, which git need not repeat after the branch of the same name."""
    def last(found):
        # where more of the path may follow a space, nothing is changed, and the search at the end stops here
        rest = found.string[found.end():].split(b'\n')[0]
        if rest.startswith(b' ') and b'/' in rest:
            return found[0]
        path = found[0][len(HOME.encode()):]
        names = [name for name in path.split(b'/') if name.strip(b'.')]
        return names[-1].rstrip(b'.') + (b'.' if path.endswith(names[-1]) and names[-1].endswith(b'.') else b'') if names else b'~'
    return re.sub(rb"(branch '([^'\n]+)') of \2(?=\s|$)", rb'\1', PLACE.sub(last, words)) if PLACE.search(words) else words


def change(source, target, old, new, later):
    """The stream of git fast-export, with the address changed, out/ gone and no paths in messages. File contents pass through untouched, except those of SWAPPED."""
    instead, message = None, False
    while line := source.readline():
        if line.startswith(b'original-oid '):
            name = line.split()[1]
            instead = later(SWAPPED[name]) if name in SWAPPED else None
            continue
        if line == b'blob\n' or line.startswith((b'commit ', b'tag ')):
            message = line != b'blob\n'
        if line.startswith(b'data '):
            left = int(line[5:])
            if message:
                words = source.read(left)
                if len(words) < left:
                    raise SystemExit('git fast-export ended early.')
                words = placeless(words)
                target.write(b'data %d\n' % len(words) + words)
                continue
            if instead is not None:
                source.read(left)
                target.write(b'data %d\n' % len(instead) + instead)
                instead = None
                continue
            target.write(line)
            while left:
                piece = source.read(min(left, 1 << 20))
                if not piece:
                    raise SystemExit('git fast-export ended early.')
                target.write(piece)
                left -= len(piece)
            continue
        if line.startswith(PEOPLE):
            line = re.sub(rb'<' + re.escape(old) + rb'>', lambda _: b'<' + new + b'>', line, flags=re.I)
        elif line.startswith(b'M ') and outside(line.split(b' ', 3)[3]) or line.startswith(b'D ') and outside(line[2:]):
            continue
        target.write(line)


def search(repo, old, new, tags=None):
    """Every reason not to publish this repository. Says where, never what."""
    found, warned = [], []
    refs = git(repo, 'for-each-ref', '--format=%(refname)').decode().split()
    for ref in refs:
        if ref != 'refs/heads/main' and not (ref.startswith('refs/tags/') and (tags is None or ref[10:] in tags)):
            found.append(f'a reference that must not leave: {ref}')
    if 'refs/heads/main' not in refs:
        found.append('there is no main')
    if (Path(repo) / 'objects/info/alternates').exists():
        found.append('it borrows objects from another repository')

    # Whatever is stored, reachable or not.
    kinds = [line.split() for line in git(repo, 'cat-file', '--batch-all-objects', '--batch-check').splitlines()]
    where = {}
    for line in git(repo, 'rev-list', '--objects', '--all').splitlines():
        name, _, path = line.partition(b' ')
        where.setdefault(name, path)
    loose = sum(1 for k in kinds if k[0] not in where)
    if loose:
        found.append(f'{loose} objects that belong to no commit')
    if touched := git(repo, 'log', '--all', '-m', '--root', '--format=%h', '--', 'out').split():
        found.append(f'out/ is in the history, for example in commit {touched[0].decode()}')

    private = {'the private address': old.lower(), 'the home folder of this computer': HOME.lower().encode()}
    kinds = [k for k in kinds if k[1] != b'tree']
    asked = tempfile.TemporaryFile()
    asked.write(b''.join(k[0] + b'\n' for k in kinds))
    asked.seek(0)
    reader = subprocess.Popen(['git', '-C', str(repo), 'cat-file', '--batch'], stdin=asked, stdout=subprocess.PIPE)
    for name, kind, size in kinds:
        if reader.stdout.readline().split()[:1] != [name]:
            raise SystemExit('git did not give every object to the search.')
        body = reader.stdout.read(int(size))
        reader.stdout.read(1)
        path = where.get(name, b'?').decode(errors='replace')
        spot = f'{path} ({name.decode()[:10]})' if kind == b'blob' else f'{kind.decode()} {name.decode()[:10]}'
        low = body.lower()
        found += [f'{what}: {spot}' for what, value in private.items() if value in low]
        if KEYS.search(body) or b'\0' not in body[:8000] and NAMED.search(body):
            found.append(f'something like a key: {spot}')
        if FINE.search(body):
            found.append(f'how lively single people were, in fine steps: {spot}')
        if RECORDING.search(body):
            found.append(f'the name of an original recording: {kind.decode()} {name.decode()[:10]}')
        if kind in (b'commit', b'tag'):
            head, _, words = body.partition(b'\n\n')
            for line in head.split(b'\n'):
                if line.startswith(PEOPLE) and b'<' + new + b'>' not in line:
                    found.append(f'an address that is not the public one, as {line.split(b" ")[0].decode()}: {spot}')
            if re.search(rb'[\w.+-]+@[\w-]+\.\w{2,}', words.replace(new, b'')):
                warned.append(f'another address in the message of {spot}')
    reader.wait()
    for path in set(where.values()):
        if RECORDING.search(path):
            found.append('a file with the name of an original recording')
        if re.search(rb'(^|/)\.env(\.|$)|\.pem$|\.p12$|id_(rsa|ed25519)', path):
            found.append(f'a file that usually holds keys: {path.decode(errors="replace")}')
    return found, warned, sum(1 for k in kinds if k[1] == b'commit'), sum(1 for k in kinds if k[1] == b'blob')


def tell(result):
    found, warned, commits, blobs = result
    for line in warned:
        print('look at:', line)
    if found:
        print(f'STOPPED. {len(found)} reasons not to publish:', *(f'  {line}' for line in found[:40]), sep='\n')
        raise SystemExit(1)
    print(f'clean: {commits} commits and {blobs} files searched')


def main():
    try:
        old, new = (os.environ[name].encode() for name in ('PRIVATE_EMAIL', 'PUBLIC_EMAIL'))
        first, folder, *tags = sys.argv[1:]
    except (KeyError, ValueError):
        raise SystemExit(__doc__)
    if b'@' not in old or not new.endswith(b'@users.noreply.github.com'):
        raise SystemExit('PRIVATE_EMAIL must be an address, and PUBLIC_EMAIL one that ends in @users.noreply.github.com.')
    if first == '--check':
        return tell(search(folder, old, new))

    here = Path(__file__).resolve().parent
    commit = git(here, 'rev-parse', '--verify', first + '^{commit}').decode().strip()
    for tag in tags:
        if subprocess.run(['git', '-C', str(here), 'merge-base', '--is-ancestor', f'refs/tags/{tag}^{{commit}}', commit]).returncode:
            raise SystemExit(f'The tag {tag} is not in the history of {first}, and would bring other commits along.')
    root = git(here, 'rev-parse', '--path-format=absolute', '--git-common-dir').decode().strip()
    with tempfile.TemporaryDirectory() as temporary:
        plain, public = Path(temporary, 'plain'), Path(temporary, 'public')
        for repo in (plain, public):
            subprocess.run(['git', 'init', '-q', '--bare', '-b', 'main', str(repo)], check=True)
        # Only the commit and the tags named come along, so no other reference can.
        git(plain, 'fetch', '-q', '--no-tags', root, f'{commit}:refs/heads/main', *(f'refs/tags/{t}:refs/tags/{t}' for t in tags))
        out = subprocess.Popen(['git', '-C', str(plain), 'fast-export', '--signed-tags=strip', '--reencode=yes', '--show-original-ids', '--all'], stdout=subprocess.PIPE)
        into = subprocess.Popen(['git', '-C', str(public), 'fast-import', '--quiet'], stdin=subprocess.PIPE)
        change(out.stdout, into.stdin, old, new, lambda name: git(root, 'cat-file', 'blob', name.decode()))
        into.stdin.close()
        if out.wait() or into.wait():
            raise SystemExit('git could not copy the history.')
        # Contents of out/ were read in but belong to no commit now.
        git(public, 'gc', '-q', '--prune=now')

        def listing(repo):
            lines = [line.split(None, 3) for line in git(repo, 'ls-tree', '-r', 'main').splitlines()]
            return [(mode, SWAPPED.get(name, name), path) for mode, _, name, path in lines if not outside(path)]
        if listing(plain) != listing(public):
            raise SystemExit('STOPPED. The files of the copy are not those of the commit.')
        if git(plain, 'rev-list', '--count', 'main') != git(public, 'rev-list', '--count', 'main'):
            raise SystemExit('STOPPED. The copy has not the same number of commits.')
        tell(search(public, old, new, tags))

        folder = Path(folder).resolve()
        if not folder.exists():
            subprocess.run(['git', 'init', '-q', '--bare', '-b', 'main', str(folder)], check=True)
        # Without force: this fails if the new history does not go on from the one that is there.
        if subprocess.run(['git', '-C', str(folder), 'fetch', '-q', '--no-tags', str(public), 'refs/heads/main:refs/heads/main', *(f'refs/tags/{t}:refs/tags/{t}' for t in tags)]).returncode:
            raise SystemExit('STOPPED. What is in the folder is not an earlier part of this history. Nothing was changed there.')
        (folder / 'FETCH_HEAD').unlink(missing_ok=True)
    print(f'main is {git(folder, "rev-parse", "main").decode()[:10]} in {folder}, made from {commit[:10]}. Nothing was sent.')


main()
