#!/usr/bin/env python3
"""Validate TXT coverage and create one reproducible ZIP per library version."""

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def check(condition, message):
    if not condition:
        raise ValueError(message)


def inspect_catalog(root):
    index = json.loads((root / "index.json").read_text(encoding="utf-8"))
    layouts = {
        "jubeat-numeric-charts-v1": PurePosixPath("charts"),
        "jubeat-numeric-charts-v2": PurePosixPath(),
    }
    charts_dir = layouts.get(index["format"])
    check(charts_dir is not None, "曲库索引格式无效")
    order = ["EXT", "ADV", "BSC"]
    check(index["order"] == order, "难度顺序无效")
    versions = {item["version"]: item for item in index["versions"]}
    check(len(versions) == len(index["versions"]), "版本名重复")
    check(all(PurePosixPath(version).parts == (version,) and version not in ("/", "..")
              and "\\" not in version for version in versions), "版本目录名无效")
    groups = {version: {} for version in versions}
    chart_counts = Counter()
    sources = Counter()
    incomplete = 0

    for song in index["songs"]:
        version = song["version"]
        file = PurePosixPath(song["file"])
        check(file.parent == charts_dir / version
              and file.name.endswith(".txt") and "\\" not in file.name, f"TXT 路径无效：{file}")
        entries = groups[version]
        check(file not in entries, f"TXT 路径重复：{file}")
        data = (root / file).read_bytes()
        check(hashlib.sha256(data).hexdigest() == song["sha256"], f"TXT 校验值不一致：{file}")
        check(data.startswith(b"\xef\xbb\xbf"), f"TXT 缺少 UTF-8 BOM：{file}")
        sections = re.split(r"^=== (EXT|ADV|BSC) ===$", data.decode("utf-8-sig"), flags=re.M)
        check(sections[1::2] == order, f"TXT 的难度段落不全或乱序：{file}")
        n_charts = 0
        for code, body in zip(order, sections[2::2]):
            chart = song["difficulties"][code]
            measure_count = len(re.findall(r"^\[\d+\]$", body, flags=re.M))
            if chart is None:
                check(measure_count == 0 and ("未提供" in body or "无音符占位" in body),
                      f"缺失难度标记无效：{file} {code}")
            else:
                check(measure_count == chart["measures"] > 0, f"小节数不一致：{file} {code}")
                sources[chart["source"]] += 1
                n_charts += 1
        chart_counts[version] += n_charts
        incomplete += n_charts != len(order)
        entries[file] = song["sha256"]

    expected_files = {file for entries in groups.values() for file in entries}
    actual_files = {PurePosixPath(file.relative_to(root).as_posix()) for file in (root / charts_dir).glob("*/*.txt")}
    check(expected_files == actual_files, "索引与 TXT 目录中的文件不一致")
    for version, entries in groups.items():
        n_charts = chart_counts[version]
        vstats = versions[version]
        check((vstats["songs"], vstats["charts"], vstats["missing"])
              == (len(entries), n_charts, len(order) * len(entries) - n_charts), f"版本统计不一致：{version}")
    counts = {
        "songs": len(expected_files), "charts": sum(chart_counts.values()),
        "missing": len(order) * len(expected_files) - sum(chart_counts.values()),
        "incomplete": incomplete, "sources": dict(sources),
    }
    check(counts == index["counts"], "曲库总数不一致")
    return groups, counts


def member_name(file):
    return f"{file.parent.name}/{file.name}"


def create_package(root, archive, entries):
    with ZipFile(archive, "w") as output:
        for file in sorted(entries):
            member = ZipInfo(member_name(file))
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            output.writestr(member, (root / file).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)


def verify_package(archive, entries):
    expected = {member_name(file): digest for file, digest in entries.items()}
    with ZipFile(archive) as zipped:
        members = zipped.namelist()
        check(len(members) == len(expected) and set(members) == expected.keys(),
              f"ZIP 文件清单不一致：{archive.name}")
        for name, digest in expected.items():
            check(hashlib.sha256(zipped.read(name)).hexdigest() == digest,
                  f"ZIP 内 TXT 校验值不一致：{name}")
    return f"{hashlib.sha256(archive.read_bytes()).hexdigest()}  {archive.name}\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalog", type=Path)
    parser.add_argument("--verify", action="store_true", help="核对已有 ZIP，无需重新打包")
    args = parser.parse_args()
    groups, counts = inspect_catalog(args.catalog)
    packages = args.catalog / "packages"
    if args.verify:
        expected_zips = {f"{version}.zip" for version in groups}
        check({file.name for file in packages.glob("*.zip")} == expected_zips, "版本 ZIP 文件清单不一致")
        sums = "".join(verify_package(packages / f"{version}.zip", entries)
                       for version, entries in groups.items())
        check(sums == (packages / "SHA256SUMS").read_text(encoding="utf-8"), "ZIP 校验清单不一致")
    else:
        check(not packages.exists(), f"版本包目录已存在：{packages}")
        with tempfile.TemporaryDirectory(prefix=".zip-", dir=args.catalog) as staging:
            staged = Path(staging) / "packages"
            staged.mkdir()
            sums = []
            for version, entries in groups.items():
                archive = staged / f"{version}.zip"
                create_package(args.catalog, archive, entries)
                sums.append(verify_package(archive, entries))
            (staged / "SHA256SUMS").write_text("".join(sums), encoding="utf-8")
            staged.rename(packages)
    print(f"已核验 {len(groups)} 个版本 ZIP、{counts['songs']} 个 TXT、{counts['charts']} 张谱面")


if __name__ == "__main__":
    main()
