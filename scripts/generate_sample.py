"""Generate the deterministic 400-guest sample wedding CSV.

Usage (PowerShell, from the repo root):
    py scripts/generate_sample.py --seed 42 --out data/sample_wedding.csv

Same seed -> byte-identical file (UTF-8, no BOM, LF line endings).
Standard library only.
"""

from __future__ import annotations

import argparse
import csv
import io
import random
import sys
from dataclasses import dataclass, field
from pathlib import Path

FIELDS = [
    "guest_id",
    "name",
    "family_group",
    "side",
    "age_group",
    "wheelchair",
    "keep_apart_with",
    "rsvp",
]

N_GUESTS = 400
N_FAMILIES = 60
N_SOLOS = 10
N_ELDERLY = 48  # ~12%
N_CHILDREN = 60  # ~15%
N_WHEELCHAIR = 12
N_WHEELCHAIR_ELDERLY = 9  # "mostly elderly"
N_KEEP_APART_PAIRS = 6
N_LATE = 8
N_NO = 6
MIN_FAMILY, MAX_FAMILY = 3, 12

# Fixed demo characters (see docs/LANE_B_SOLVER.md section 3.1).
NANI_FAMILY = 1  # SHARMA_1, bride
RAJU_FAMILY = 2  # VERMA_2, groom
MOHAN_FAMILY = 17  # VERMA_17, groom (a different Verma family)
LATE_FAMILY_GROUP = "SHARMA_9"  # used by data/late_family_sharma.json; never generated here
RESERVED_IDS = {"nani": "G001", "raju": "G002", "mohan": "G117"}

# Names that must stay unique to the demo characters and the late family.
RESERVED_NAMES = {
    "Kamla Devi Sharma",
    "Raju Verma",
    "Mohan Verma",
    "Shanti Devi Sharma",
    "Suresh Sharma",
    "Meena Sharma",
    "Rohan Sharma",
    "Aarav Sharma",
    "Diya Sharma",
}

SURNAMES = [
    "Sharma", "Verma", "Gupta", "Iyer", "Reddy", "Nair", "Patel", "Singh",
    "Kapoor", "Mehta", "Joshi", "Rao", "Das", "Banerjee", "Khan", "Agarwal",
    "Chopra", "Malhotra", "Pillai", "Menon", "Chatterjee", "Mukherjee", "Bhat",
    "Kulkarni", "Deshpande", "Shetty", "Saxena", "Mishra", "Pandey", "Ghosh",
    "Sinha", "Bose", "Qureshi", "Siddiqui",
]  # fmt: skip

POOLS = {
    "default": {
        ("elderly", "m"): [
            "Ramesh Chandra",
            "Shyam Lal",
            "Hari Prasad",
            "Gopal",
            "Krishnan",
            "Narayan",
            "Mahesh Chand",
            "Om Prakash",
            "Balram",
            "Jagdish",
            "Raghunath",
            "Govind",
            "Subramaniam",
            "Dinanath",
            "Brij Mohan",
        ],
        ("elderly", "f"): [
            "Savitri",
            "Saraswati",
            "Parvati",
            "Sushila",
            "Kaushalya",
            "Janaki",
            "Bimla",
            "Lalita",
            "Vimla",
            "Annapurna",
            "Rukmini",
            "Durga Devi",
            "Kamini",
            "Sarla",
        ],
        ("adult", "m"): [
            "Suresh",
            "Rakesh",
            "Anil",
            "Sunil",
            "Vijay",
            "Ajay",
            "Sanjay",
            "Manoj",
            "Deepak",
            "Amit",
            "Rahul",
            "Vikram",
            "Arun",
            "Ravi",
            "Ashok",
            "Rajesh",
            "Naveen",
            "Kiran",
            "Prakash",
            "Sandeep",
            "Nitin",
            "Gaurav",
            "Harish",
            "Venkat",
            "Srinivas",
            "Karthik",
            "Anand",
            "Pradeep",
            "Rohit",
            "Varun",
        ],
        ("adult", "f"): [
            "Sunita",
            "Anita",
            "Meena",
            "Priya",
            "Neha",
            "Pooja",
            "Kavita",
            "Rekha",
            "Sapna",
            "Deepa",
            "Lakshmi",
            "Anjali",
            "Swati",
            "Nisha",
            "Divya",
            "Shweta",
            "Radha",
            "Geeta",
            "Asha",
            "Usha",
            "Padma",
            "Jyoti",
            "Shalini",
            "Rani",
            "Vandana",
            "Smita",
            "Bhavna",
        ],
        ("child", "m"): [
            "Aarav",
            "Vivaan",
            "Aditya",
            "Arjun",
            "Reyansh",
            "Ishaan",
            "Kabir",
            "Advik",
            "Krish",
            "Dhruv",
            "Vihaan",
            "Shaurya",
            "Atharv",
            "Ayush",
        ],
        ("child", "f"): [
            "Ananya",
            "Diya",
            "Aadhya",
            "Saanvi",
            "Myra",
            "Kiara",
            "Ira",
            "Navya",
            "Pari",
            "Riya",
            "Tara",
            "Anika",
            "Avni",
            "Kavya",
        ],
    },
    "muslim": {
        ("elderly", "m"): [
            "Abdul Rahim",
            "Mohammed Yusuf",
            "Ghulam Nabi",
            "Bashir Ahmed",
            "Abdul Karim",
        ],
        ("elderly", "f"): ["Zubeida", "Hamida Begum", "Khatoon", "Mehrunnisa", "Shamim Bano"],
        ("adult", "m"): [
            "Imran",
            "Salman",
            "Faisal",
            "Arif",
            "Javed",
            "Zubair",
            "Tariq",
            "Asif",
            "Irfan",
            "Sohail",
        ],
        ("adult", "f"): [
            "Ayesha",
            "Fatima",
            "Zainab",
            "Sana",
            "Nazia",
            "Rukhsar",
            "Farah",
            "Shabana",
            "Heena",
        ],
        ("child", "m"): ["Ayaan", "Rehan", "Arham", "Zayan", "Aariz", "Rayyan"],
        ("child", "f"): ["Zara", "Aisha", "Inaya", "Alina", "Mahira", "Hiba"],
    },
    "sikh": {
        ("elderly", "m"): ["Kartar", "Gurbachan", "Joginder", "Mohinder", "Baldev"],
        ("elderly", "f"): ["Surjit", "Gurdev", "Pritam", "Harbans", "Swaran"],
        ("adult", "m"): [
            "Gurpreet",
            "Harjeet",
            "Manpreet",
            "Amrinder",
            "Balwinder",
            "Kuldeep",
            "Paramjit",
            "Jaspal",
        ],
        ("adult", "f"): [
            "Simran",
            "Harleen",
            "Navneet",
            "Gurleen",
            "Jasleen",
            "Manjeet",
            "Rupinder",
        ],
        ("child", "m"): ["Ekam", "Fateh", "Arjan", "Sehaj", "Gurbaaz"],
        ("child", "f"): ["Noor", "Jasmeet", "Mehar", "Amrit", "Ishmeet"],
    },
}

COMMUNITY = {"Khan": "muslim", "Qureshi": "muslim", "Siddiqui": "muslim", "Singh": "sikh"}


@dataclass
class Person:
    family: int  # 0 = solo friend
    surname: str
    age: str  # child | adult | elderly
    gender: str  # m | f
    side: str = ""
    name: str = ""
    wheelchair: bool = False
    rsvp: str = "yes"
    role: str = ""  # nani | raju | mohan | ""
    guest_id: str = ""
    keep_apart: list[str] = field(default_factory=list)


def family_sizes(rng: random.Random, n_families: int, total: int) -> list[int]:
    sizes = [rng.randint(MIN_FAMILY, 10) for _ in range(n_families)]
    while sum(sizes) != total:
        i = rng.randrange(n_families)
        if sum(sizes) < total and sizes[i] < MAX_FAMILY:
            sizes[i] += 1
        elif sum(sizes) > total and sizes[i] > MIN_FAMILY:
            sizes[i] -= 1
    return sizes


def family_surnames(rng: random.Random, n_families: int) -> list[str]:
    """Surname per family index; each surname is used by at most 2 families."""
    names = [""]  # index 0 unused (solos)
    used = {"Sharma": 1, "Verma": 2}  # SHARMA_1, VERMA_2, VERMA_17
    for f in range(1, n_families + 1):
        if f == NANI_FAMILY:
            names.append("Sharma")
        elif f in (RAJU_FAMILY, MOHAN_FAMILY):
            names.append("Verma")
        else:
            choices = [s for s in SURNAMES if used.get(s, 0) < 2]
            if f == 9:  # SHARMA_9 is the late demo family
                choices = [s for s in choices if s != "Sharma"]
            s = rng.choice(choices)
            used[s] = used.get(s, 0) + 1
            names.append(s)
    return names


def distribute(rng, counts, total, caps):
    """Add 1 to a random eligible family until sum == total."""
    while sum(counts.values()) < total:
        eligible = [f for f in counts if caps(f)]
        if not eligible:
            raise RuntimeError("cannot distribute ages; adjust targets")
        counts[rng.choice(eligible)] += 1


def build_people(rng: random.Random) -> list[Person]:
    n_family_guests = N_GUESTS - N_SOLOS
    sizes = family_sizes(rng, N_FAMILIES, n_family_guests)
    surnames = family_surnames(rng, N_FAMILIES)
    fams = range(1, N_FAMILIES + 1)
    size = {f: sizes[f - 1] for f in fams}

    elderly = {f: 0 for f in fams}
    children = {f: 0 for f in fams}
    elderly[NANI_FAMILY] = 1
    # Every family keeps at least one adult (so children always have one, and
    # the demo uncles are adults).
    distribute(
        rng,
        elderly,
        N_ELDERLY,
        lambda f: elderly[f] < (3 if size[f] >= 9 else 2) and elderly[f] + 1 <= size[f] - 1,
    )
    distribute(
        rng,
        children,
        N_CHILDREN,
        lambda f: children[f] < min(4, size[f] // 2)
        and elderly[f] + children[f] + 1 <= size[f] - 1,
    )

    people: list[Person] = []
    for f in fams:
        ages = (
            ["elderly"] * elderly[f]
            + ["adult"] * (size[f] - elderly[f] - children[f])
            + ["child"] * children[f]
        )
        for age in ages:
            people.append(Person(f, surnames[f], age, rng.choice("mf")))
    for _ in range(N_SOLOS):
        people.append(Person(0, rng.choice(SURNAMES), "adult", rng.choice("mf")))

    # Demo characters.
    nani = next(p for p in people if p.family == NANI_FAMILY and p.age == "elderly")
    nani.role, nani.gender, nani.name = "nani", "f", "Kamla Devi Sharma"
    raju = next(p for p in people if p.family == RAJU_FAMILY and p.age == "adult")
    raju.role, raju.gender, raju.name = "raju", "m", "Raju Verma"
    mohan = next(p for p in people if p.family == MOHAN_FAMILY and p.age == "adult")
    mohan.role, mohan.gender, mohan.name = "mohan", "m", "Mohan Verma"
    return people


def assign_sides(people: list[Person]) -> None:
    fixed = {NANI_FAMILY: "bride", RAJU_FAMILY: "groom", MOHAN_FAMILY: "groom"}
    counts = {"bride": 0, "groom": 0}
    groups: dict[object, list[Person]] = {}
    for i, p in enumerate(people):
        groups.setdefault(p.family if p.family else ("solo", i), []).append(p)
    for f in fixed:
        counts[fixed[f]] += len(groups[f])
    for key, members in groups.items():
        side = fixed.get(key) if not isinstance(key, tuple) else None
        if side is None:
            side = min(counts, key=lambda s: (counts[s], s))
            counts[side] += len(members)
        for p in members:
            p.side = side


def assign_names(rng: random.Random, people: list[Person]) -> None:
    used = set(RESERVED_NAMES)
    for p in people:
        if p.name:
            continue
        pool = POOLS[COMMUNITY.get(p.surname, "default")][(p.age, p.gender)]
        surname = "Kaur" if p.surname == "Singh" and p.gender == "f" else p.surname
        for _ in range(200):
            name = f"{rng.choice(pool)} {surname}"
            if name not in used:
                break
        else:
            raise RuntimeError(f"name pool exhausted for {p.surname} {p.age}")
        used.add(name)
        p.name = name


def assign_ids(people: list[Person]) -> None:
    reserved = {RESERVED_IDS[p.role]: p for p in people if p.role}
    free_ids = (f"G{i:03d}" for i in range(1, N_GUESTS + 1) if f"G{i:03d}" not in reserved)
    for p in people:
        p.guest_id = RESERVED_IDS[p.role] if p.role else next(free_ids)


def adults_seated(people: list[Person], family: int) -> int:
    return sum(1 for p in people if p.family == family and p.age != "child" and p.rsvp != "no")


def assign_flags(rng: random.Random, people: list[Person]) -> None:
    by_id = {p.guest_id: p for p in people}

    # Wheelchair: 9 elderly + 3 adults, each from a different family, not in Nani's family.
    used_families = {NANI_FAMILY}
    for age, n in (
        ("elderly", N_WHEELCHAIR_ELDERLY),
        ("adult", N_WHEELCHAIR - N_WHEELCHAIR_ELDERLY),
    ):
        cands = [p for p in people if p.age == age and p.family and not p.role]
        rng.shuffle(cands)
        picked = 0
        for p in cands:
            if picked == n:
                break
            if p.family not in used_families:
                p.wheelchair = True
                used_families.add(p.family)
                picked += 1
        if picked != n:
            raise RuntimeError("not enough families for wheelchair users")

    # Keep-apart: Raju-Mohan plus 5 more adult pairs; all 12 people from distinct families.
    pairs = [(by_id["G002"], by_id["G117"])]
    taken = {RAJU_FAMILY, MOHAN_FAMILY}
    cands = [p for p in people if p.age == "adult" and not p.role and not p.wheelchair]
    rng.shuffle(cands)
    pool = []
    for p in cands:
        key = p.family or ("solo", p.guest_id)
        if key not in taken:
            taken.add(key)
            pool.append(p)
        if len(pool) == 2 * (N_KEEP_APART_PAIRS - 1):
            break
    pairs += [(pool[i], pool[i + 1]) for i in range(0, len(pool), 2)]
    for a, b in pairs:
        a.keep_apart.append(b.guest_id)
        b.keep_apart.append(a.guest_id)

    # RSVP "no": adults only, and only where the family keeps another seated adult/elderly.
    cands = [
        p
        for p in people
        if p.age == "adult" and not p.role and not p.wheelchair and not p.keep_apart
    ]
    rng.shuffle(cands)
    n = 0
    for p in cands:
        if n == N_NO:
            break
        if p.family == 0 or adults_seated(people, p.family) >= 2:
            p.rsvp = "no"
            n += 1

    # RSVP "late": anyone else (late guests are still seated).
    cands = [p for p in people if p.rsvp == "yes" and not p.role]
    for p in rng.sample(cands, N_LATE):
        p.rsvp = "late"


def check(people: list[Person]) -> None:
    ids = [p.guest_id for p in people]
    assert len(people) == N_GUESTS and len(set(ids)) == N_GUESTS
    assert sorted(ids) == [f"G{i:03d}" for i in range(1, N_GUESTS + 1)]
    assert len({p.name for p in people}) == N_GUESTS, "duplicate names"
    assert sum(p.wheelchair for p in people) == N_WHEELCHAIR
    links = {tuple(sorted((p.guest_id, k))) for p in people for k in p.keep_apart}
    assert len(links) == N_KEEP_APART_PAIRS
    by_id = {p.guest_id: p for p in people}
    for a, b in links:
        assert by_id[a].family != by_id[b].family or by_id[a].family == 0
        assert by_id[a].age != "child" and by_id[b].age != "child"
    for f in range(1, N_FAMILIES + 1):
        members = [p for p in people if p.family == f]
        assert len({p.side for p in members}) == 1, f"family {f} split across sides"
        if any(p.age == "child" and p.rsvp != "no" for p in members):
            assert adults_seated(people, f) >= 1, f"family {f} child without adult"
    nani, raju, mohan = by_id["G001"], by_id["G002"], by_id["G117"]
    assert (nani.name, nani.age, nani.side, nani.family) == (
        "Kamla Devi Sharma",
        "elderly",
        "bride",
        1,
    )
    assert (raju.name, raju.side, raju.family) == ("Raju Verma", "groom", 2)
    assert (mohan.name, mohan.side) == ("Mohan Verma", "groom") and mohan.family != raju.family
    assert "G117" in raju.keep_apart
    assert all(p.rsvp != "no" for p in (nani, raju, mohan))


def family_group(p: Person) -> str:
    return f"{p.surname.upper()}_{p.family}" if p.family else ""


def render(people: list[Person]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=FIELDS, lineterminator="\n")
    w.writeheader()
    for p in sorted(people, key=lambda p: p.guest_id):
        w.writerow(
            {
                "guest_id": p.guest_id,
                "name": p.name,
                "family_group": family_group(p),
                "side": p.side,
                "age_group": p.age,
                "wheelchair": "yes" if p.wheelchair else "no",
                "keep_apart_with": ";".join(sorted(p.keep_apart)),
                "rsvp": p.rsvp,
            }
        )
    return buf.getvalue()


def generate(seed: int) -> tuple[str, list[Person]]:
    rng = random.Random(seed)
    people = build_people(rng)
    assign_sides(people)
    assign_names(rng, people)
    assign_ids(people)
    assign_flags(rng, people)
    check(people)
    assert all(family_group(p) != LATE_FAMILY_GROUP for p in people)
    return render(people), people


def summary(people: list[Person]) -> str:
    def count(pred):
        return sum(1 for p in people if pred(p))

    fam_sizes = {}
    for p in people:
        if p.family:
            fam_sizes[p.family] = fam_sizes.get(p.family, 0) + 1
    smallest, largest = min(fam_sizes.values()), max(fam_sizes.values())
    ages = {a: count(lambda p, a=a: p.age == a) for a in ("elderly", "child", "adult")}
    rsvp = {r: count(lambda p, r=r: p.rsvp == r) for r in ("yes", "late", "no")}
    wheel = count(lambda p: p.wheelchair)
    wheel_elderly = count(lambda p: p.wheelchair and p.age == "elderly")
    return (
        f"guests={len(people)} families={len(fam_sizes)} (sizes {smallest}-{largest}) "
        f"solos={count(lambda p: not p.family)}\n"
        f"bride={count(lambda p: p.side == 'bride')} groom={count(lambda p: p.side == 'groom')}\n"
        f"elderly={ages['elderly']} children={ages['child']} adults={ages['adult']}\n"
        f"wheelchair={wheel} (elderly {wheel_elderly}) "
        f"keep_apart_pairs={count(lambda p: p.keep_apart) // 2}\n"
        f"rsvp yes={rsvp['yes']} late={rsvp['late']} no={rsvp['no']} "
        f"-> seated={len(people) - rsvp['no']}"
    )


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument(
        "--out",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data" / "sample_wedding.csv",
    )
    args = ap.parse_args(argv)
    text, people = generate(args.seed)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(text.encode("utf-8"))
    print(f"wrote {args.out}", file=sys.stderr)
    print(summary(people), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
