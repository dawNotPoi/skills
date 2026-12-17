#!/usr/bin/env python3
"""Check, copy, multi-host sync, or fetch external skills; Python 3.9+, stdlib only."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen


class LibraryError(ValueError):
    """Invalid library structure or unsafe installation request."""


HOST_DESTS: dict[str, Path] = {
    "codex": Path.home() / ".agents" / "skills",
    "claude": Path.home() / ".claude" / "skills",
    "cursor": Path.home() / ".cursor" / "skills",
}


def metadata(path: Path) -> dict[str, str]:
    """Read the repository's deliberately restricted two-scalar frontmatter."""
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    if not lines or lines[0] != "---":
        raise LibraryError(f"Missing frontmatter: {path}")
    try:
        end = lines.index("---", 1)
    except ValueError as exc:
        raise LibraryError(f"Unclosed frontmatter: {path}") from exc
    fields = {}
    for line in lines[1:end]:
        if not line.strip():
            continue
        match = re.fullmatch(r"(name|description): (.+)", line)
        if not match:
            raise LibraryError(f"Use plain one-line name/description fields: {path}")
        key, value = match.groups()
        if key in fields:
            raise LibraryError(f"Duplicate {key}: {path}")
        if value != value.strip() or value[0] in "|>'\"[{!&*#" or ": " in value or " #" in value:
            raise LibraryError(f"Unsupported scalar syntax for {key}: {path}")
        fields[key] = value
    name, description = fields.get("name", ""), fields.get("description", "")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name) or len(name) > 64:
        raise LibraryError(f"Invalid skill name: {path}")
    if name != path.parent.name:
        raise LibraryError(f"Folder/name mismatch: {path}")
    if not 1 <= len(description) <= 1024:
        raise LibraryError(f"Invalid description length: {path}")
    if not any(line.strip() for line in lines[end + 1:]):
        raise LibraryError(f"Missing instructions: {path}")
    return fields


def discover(root: Path) -> dict[str, Path]:
    root = root.resolve()
    skill_root = root / "skills"
    if not skill_root.is_dir():
        raise LibraryError(f"Missing skills directory: {root}")
    # Canonical source must not hide external content behind symlinks.
    if any(p.is_symlink() for p in skill_root.rglob("*")):
        raise LibraryError("Symlinks are not allowed in canonical skill sources")
    found = {}
    for path in sorted(skill_root.rglob("SKILL.md")):
        if len(path.relative_to(skill_root).parts) != 3:
            raise LibraryError(f"Expected skills/<domain>/<name>/SKILL.md: {path}")
        fields = metadata(path)
        name = fields["name"]
        if name in found:
            raise LibraryError(f"Duplicate skill name: {name}")
        found[name] = path.parent
    if not found:
        raise LibraryError("No skills found")
    return found


def prose(text: str) -> str:
    """Exclude fenced examples from the simple Markdown link check."""
    return re.sub(r"(?ms)^```[^\n]*\n.*?^```[^\n]*$", "", text)


def check(root: Path) -> int:
    root = root.resolve()
    found = discover(root)
    for required in ("README.md", "AGENTS.md", "CLAUDE.md", "skills/INDEX.md"):
        if not (root / required).is_file():
            raise LibraryError(f"Missing entry: {required}")
    entries = re.findall(r"\[([a-z0-9-]+)\]\(([^)]+/SKILL\.md)\)",
                         (root / "skills/INDEX.md").read_text(encoding="utf-8"))
    expected = {(name, (folder / "SKILL.md").relative_to(root / "skills").as_posix())
                for name, folder in found.items()}
    if len(entries) != len(expected) or set(entries) != expected:
        raise LibraryError("skills/INDEX.md is stale, duplicated, or incomplete")
    for folder in found.values():
        if not (folder.parent / "README.md").is_file():
            raise LibraryError(f"Missing domain README: {folder.parent}")
    for path in root.rglob("*.md"):
        if ".git" in path.relative_to(root).parts:
            continue
        for target in re.findall(r"(?<!!)\[[^\]\n]+\]\(([^)\s]+)\)",
                                 prose(path.read_text(encoding="utf-8"))):
            url = urlsplit(target)
            if url.scheme or url.netloc or not url.path:
                continue
            resolved = (path.parent / unquote(url.path)).resolve()
            if not resolved.is_relative_to(root) or not resolved.exists():
                raise LibraryError(f"Broken or escaping link in {path}: {target}")
    if "@AGENTS.md" not in (root / "CLAUDE.md").read_text(encoding="utf-8"):
        raise LibraryError("CLAUDE.md must refer to the shared AGENTS.md bootstrap")
    return len(found)


def install(root: Path, dest: Path, names: list[str], all_skills: bool = False,
            apply: bool = False) -> list[str]:
    """Preflight all paths; copy complete leaf folders, never overwrite."""
    root, dest = root.resolve(), dest.expanduser().resolve()
    found = discover(root)
    if all_skills and names:
        raise LibraryError("Choose --all or --skill, not both")
    chosen = sorted(found) if all_skills else sorted(set(names))
    if not chosen:
        raise LibraryError("Choose --all or at least one --skill")
    unknown = set(chosen) - set(found)
    if unknown:
        raise LibraryError(f"Unknown skills: {', '.join(sorted(unknown))}")
    if dest == root or dest.is_relative_to(root / "skills"):
        raise LibraryError("Do not install into the canonical library source")
    if dest.exists() and not dest.is_dir():
        raise LibraryError(f"Destination is not a directory: {dest}")
    for name in chosen:
        target = dest / name
        if target.exists() or target.is_symlink():
            raise LibraryError(f"Refusing to overwrite existing installation: {target}")
    actions = [f"{found[name]} -> {dest / name}" for name in chosen]
    if apply:
        dest.mkdir(parents=True, exist_ok=True)
        for name in chosen:
            # copytree rejects a destination created after preflight as well.
            shutil.copytree(found[name], dest / name)
    return actions


def _is_link_or_junction(path: Path) -> bool:
    if path.is_symlink():
        return True
    if os.name == "nt" and os.path.lexists(path):
        try:
            st = os.lstat(path)
            return bool(getattr(st, "st_file_attributes", 0) & 0x400)
        except OSError:
            return False
    return False


def _remove_target(target: Path) -> None:
    if target.is_symlink():
        target.unlink()
    elif os.name == "nt" and _is_link_or_junction(target):
        # Removing a directory junction via rmdir does not delete target contents.
        os.rmdir(target)
    elif target.is_dir():
        shutil.rmtree(target)
    elif target.exists():
        target.unlink()


def _create_link(src: Path, target: Path) -> None:
    if os.name == "nt":
        result = subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(target), str(src)],
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            raise OSError(result.stderr.strip() or result.stdout.strip() or "mklink /J failed")
    else:
        target.symlink_to(src, target_is_directory=True)


def sync_antigravity(root: Path, config_path: Path | None = None,
                     apply: bool = False,
                     extra_paths: list[Path] | None = None) -> list[str]:
    """Register domain folders in Antigravity global skills.json (zero-copy)."""
    root = root.resolve()
    found = discover(root)
    config = (config_path or (Path.home() / ".gemini" / "config" / "skills.json")).expanduser().resolve()
    domain_dirs = sorted({folder.parent.resolve() for folder in found.values()})
    desired = [p.as_posix() for p in domain_dirs]
    if extra_paths:
        for extra in extra_paths:
            resolved = extra.expanduser().resolve()
            if not resolved.is_dir():
                raise LibraryError(f"Extra skills directory does not exist: {resolved}")
            desired.append(resolved.as_posix())

    data: dict = {}
    if config.exists():
        loaded = json.loads(config.read_text(encoding="utf-8"))
        if not isinstance(loaded, dict):
            raise LibraryError(f"Expected JSON object in {config}")
        data = loaded
    entries = data.get("entries", [])
    if not isinstance(entries, list):
        raise LibraryError(f"Expected 'entries' list in {config}")

    existing_norm = {
        Path(e["path"]).expanduser().resolve().as_posix().lower()
        for e in entries
        if isinstance(e, dict) and isinstance(e.get("path"), str)
    }
    actions: list[str] = []
    added = 0
    for item in desired:
        norm = Path(item).resolve().as_posix().lower()
        if norm in existing_norm:
            actions.append(f"[antigravity] keep {item}")
        else:
            entries.append({"path": item})
            existing_norm.add(norm)
            added += 1
            actions.append(f"[antigravity] add  {item} -> {config}")
    if apply and added > 0:
        data["entries"] = entries
        config.parent.mkdir(parents=True, exist_ok=True)
        config.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return actions


def sync_directory_host(root: Path, dest: Path, mode: str = "auto",
                        apply: bool = False, force: bool = False,
                        label: str = "host") -> list[str]:
    """Sync leaf skills into a directory-based host (~/.agents/skills, ~/.claude/skills, etc.)."""
    if mode not in ("auto", "link", "copy"):
        raise LibraryError(f"Unsupported sync mode: {mode}")
    root, dest = root.resolve(), dest.expanduser().resolve()
    found = discover(root)
    if dest == root or dest.is_relative_to(root / "skills"):
        raise LibraryError("Do not sync into the canonical library source")
    if dest.exists() and not dest.is_dir():
        raise LibraryError(f"Destination is not a directory: {dest}")

    plan: list[tuple[str, Path, Path, str]] = []
    for name in sorted(found):
        src = found[name]
        target = dest / name
        if os.path.lexists(target):
            if _is_link_or_junction(target):
                try:
                    resolved = target.resolve()
                except OSError:
                    resolved = None
                if resolved == src and mode != "copy":
                    plan.append(("keep", src, target, f"[{label}] keep {name}"))
                    continue
                if resolved and resolved.is_relative_to(root / "skills"):
                    plan.append(("replace", src, target, f"[{label}] update {name} -> {target}"))
                    continue
            if not force:
                raise LibraryError(
                    f"Existing non-managed path blocks sync: {target} (pass --force to replace)"
                )
            plan.append(("replace", src, target, f"[{label}] replace {name} -> {target}"))
        else:
            plan.append(("create", src, target, f"[{label}] {mode} {name} -> {target}"))

    if apply:
        dest.mkdir(parents=True, exist_ok=True)
        for op, src, target, _ in plan:
            if op == "keep":
                continue
            if op == "replace":
                _remove_target(target)
            if mode == "copy":
                shutil.copytree(src, target)
            elif mode == "link":
                _create_link(src, target)
            else:
                try:
                    _create_link(src, target)
                except OSError:
                    shutil.copytree(src, target)
    return [msg for _, _, _, msg in plan]


def _validate_rel_path(rel_path: str) -> list[str]:
    parts = rel_path.split("/")
    if any(
        not re.fullmatch(r"[\w.-]+", part)
        or part in (".", "..")
        or part.endswith(".")
        or PureWindowsPath(part).is_reserved()
        for part in parts
    ):
        raise LibraryError(f"Unsafe relative path in external manifest: {rel_path}")
    return parts


def _download_verified(url: str, expected_sha256: str, retries: int = 3) -> bytes:
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            req = Request(url, headers={"User-Agent": "dawNotPoi-skills-fetcher/1.0"})
            with urlopen(req, timeout=25) as resp:
                data = resp.read(4 * 1024 * 1024)
            actual = hashlib.sha256(data).hexdigest()
            if actual != expected_sha256:
                raise LibraryError(f"SHA-256 mismatch for {url}: got {actual}, expected {expected_sha256}")
            return data
        except LibraryError:
            raise
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if attempt < retries:
                time.sleep(0.8 * attempt)
    raise LibraryError(f"Failed to download {url}: {last_err}")


def _is_external_verified(target_dir: Path, files: dict[str, str]) -> bool:
    if not target_dir.is_dir():
        return False
    for rel_path, digest in files.items():
        fp = target_dir / rel_path
        if not fp.is_file():
            return False
        if hashlib.sha256(fp.read_bytes()).hexdigest() != digest:
            return False
    return True


def fetch_external(root: Path, dest: Path, items: list[str] | None = None,
                   apply: bool = False, force: bool = False) -> list[str]:
    """Fetch SHA-256 verified third-party reference skills into a separate local directory."""
    root = root.resolve()
    dest = dest.expanduser().resolve()
    if dest == root or dest.is_relative_to(root):
        raise LibraryError("External skills cache must live outside the personal skills repository")
    manifest_path = root / "presets" / "external-skills.json"
    if not manifest_path.is_file():
        raise LibraryError(f"Missing external manifest: {manifest_path}")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or not manifest:
        raise LibraryError(f"Invalid external manifest: {manifest_path}")

    chosen = sorted(set(items)) if items else sorted(manifest)
    unknown = set(chosen) - set(manifest)
    if unknown:
        raise LibraryError(f"Unknown external items: {', '.join(sorted(unknown))}")

    actions: list[str] = []
    to_fetch: list[str] = []
    for key in chosen:
        spec = manifest[key]
        files = spec.get("files", {})
        for rel in files:
            _validate_rel_path(rel)
        target_dir = dest / key
        if not force and _is_external_verified(target_dir, files):
            actions.append(f"[external] keep  {key} ({len(files)} files verified)")
        else:
            actions.append(f"[external] fetch {key} ({len(files)} files) -> {target_dir}")
            to_fetch.append(key)

    if not apply or not to_fetch:
        return actions

    dest.mkdir(parents=True, exist_ok=True)
    for key in to_fetch:
        spec = manifest[key]
        folder = "" if spec["path"] == "." else spec["path"].strip("/") + "/"
        base_url = f"https://raw.githubusercontent.com/{spec['repo']}/{spec['ref']}/{folder}"
        files: dict[str, str] = spec["files"]
        target_dir = dest / key
        with tempfile.TemporaryDirectory(dir=dest, prefix=f".tmp-{key}-") as tmp:
            stage = Path(tmp) / key
            stage.mkdir(parents=True, exist_ok=True)
            with ThreadPoolExecutor(max_workers=8) as pool:
                futures = {
                    pool.submit(_download_verified, base_url + rel, digest): rel
                    for rel, digest in files.items()
                }
                for fut in as_completed(futures):
                    rel = futures[fut]
                    data = fut.result()
                    out = stage / rel
                    out.parent.mkdir(parents=True, exist_ok=True)
                    out.write_bytes(data)
            if target_dir.exists() or target_dir.is_symlink():
                _remove_target(target_dir)
            stage.rename(target_dir)
    return actions


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("list")
    commands.add_parser("check")

    sub_install = commands.add_parser("install")
    sub_install.add_argument("--dest", type=Path, required=True)
    select = sub_install.add_mutually_exclusive_group(required=True)
    select.add_argument("--all", action="store_true")
    select.add_argument("--skill", action="append", default=[])
    sub_install.add_argument("--apply", action="store_true", help="write files (default is dry-run)")

    sub_sync = commands.add_parser("sync")
    sub_sync.add_argument(
        "--host",
        choices=["antigravity", "codex", "claude", "cursor", "all"],
        default="all",
    )
    sub_sync.add_argument("--mode", choices=["auto", "link", "copy"], default="auto")
    sub_sync.add_argument("--antigravity-config", type=Path, default=None)
    sub_sync.add_argument("--extra-path", type=Path, action="append", default=[])
    sub_sync.add_argument("--force", action="store_true")
    sub_sync.add_argument("--apply", action="store_true", help="apply changes (default is dry-run)")

    sub_ext = commands.add_parser("fetch-external")
    sub_ext.add_argument("--dest", type=Path, required=True)
    sub_ext.add_argument("--item", action="append", default=[])
    sub_ext.add_argument("--force", action="store_true")
    sub_ext.add_argument("--apply", action="store_true", help="download files (default is dry-run)")

    args = parser.parse_args(argv)
    root = Path(__file__).resolve().parents[1]
    try:
        if args.command == "check":
            print(f"OK: {check(root)} skills; layout, metadata, index and local Markdown links")
        elif args.command == "list":
            for name, folder in discover(root).items():
                print(f"{name}\t{folder.relative_to(root).as_posix()}")
        elif args.command == "install":
            actions = install(root, args.dest, args.skill, args.all, args.apply)
            print("Copied:" if args.apply else "Dry-run; add --apply to copy:")
            print("\n".join(actions))
        elif args.command == "sync":
            actions: list[str] = []
            hosts = ["antigravity", "codex", "claude", "cursor"] if args.host == "all" else [args.host]
            for host in hosts:
                if host == "antigravity":
                    actions.extend(
                        sync_antigravity(
                            root,
                            config_path=args.antigravity_config,
                            apply=args.apply,
                            extra_paths=args.extra_path,
                        )
                    )
                else:
                    dest = HOST_DESTS[host]
                    # In --host all, only sync hosts whose parent config dir already exists.
                    if args.host == "all" and not dest.parent.exists():
                        actions.append(f"[{host}] skip (not installed: {dest.parent})")
                        continue
                    actions.extend(
                        sync_directory_host(
                            root,
                            dest,
                            mode=args.mode,
                            apply=args.apply,
                            force=args.force,
                            label=host,
                        )
                    )
            print("Synced:" if args.apply else "Dry-run; add --apply to sync:")
            print("\n".join(actions))
        elif args.command == "fetch-external":
            actions = fetch_external(root, args.dest, args.item or None, args.apply, args.force)
            print("Fetched:" if args.apply else "Dry-run; add --apply to download:")
            print("\n".join(actions))
    except (LibraryError, OSError, UnicodeError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
