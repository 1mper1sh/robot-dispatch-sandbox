"""Read the original Moving AI MAPF ZIP archives without extracting them."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile

MAPS = ['empty-16-16', 'random-32-32-20', 'maze-32-32-2', 'warehouse-10-20-10-2-1']


def scenarios(directory, name, fleet):
    with ZipFile(directory / f'{name}.map.zip') as archive:
        rows = archive.read(f'{name}.map').decode().splitlines()[4:]
    width = len(rows[0])
    walls = [i for i, tile in enumerate(''.join(rows)) if tile != '.']
    count = 64 if fleet else 16
    groups = ['random'] if fleet else ['random', 'even']
    for group in groups:
        with ZipFile(directory / f'{name}.map-scen-{group}.zip') as archive:
            for number in range(1, 26):
                filename = f'scen-{group}/{name}-{group}-{number}.scen'
                data = archive.read(filename).decode().splitlines()[1:count+1]
                starts, goals = [], []
                for line in data:
                    x, y, u, v = map(int, line.split()[4:8])
                    starts.append(y * width + x)
                    goals.append(v * width + u)
                if len(starts) != count:
                    raise ValueError(filename)
                yield dict(name=name, group=group, number=number, width=width,
                           height=len(rows), walls=walls, starts=starts, goals=goals)


if __name__ == '__main__':
    fleet = '--fleet' in sys.argv[2:]
    for map_name in (MAPS[-1:] if fleet else MAPS):
        for scene in scenarios(Path(sys.argv[1]), map_name, fleet):
            print(json.dumps(scene))
