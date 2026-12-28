"""Read the original Moving AI MAPF ZIP archives without extracting them."""
import json
from pathlib import Path
import sys
from zipfile import ZipFile

MAPS = ['empty-16-16', 'random-32-32-20', 'maze-32-32-2', 'warehouse-10-20-10-2-1']


def scenarios(directory, name):
    with ZipFile(directory / f'{name}.map.zip') as archive:
        rows = archive.read(f'{name}.map').decode().splitlines()[4:]
    width = len(rows[0])
    walls = [i for i, tile in enumerate(''.join(rows)) if tile != '.']
    for group in ['random', 'even']:
        with ZipFile(directory / f'{name}.map-scen-{group}.zip') as archive:
            for number in range(1, 26):
                filename = f'scen-{group}/{name}-{group}-{number}.scen'
                data = archive.read(filename).decode().splitlines()[1:17]
                starts, goals = [], []
                for line in data:
                    x, y, u, v = map(int, line.split()[4:8])
                    starts.append(y * width + x)
                    goals.append(v * width + u)
                if len(starts) != 16:
                    raise ValueError(filename)
                yield dict(name=name, group=group, number=number, width=width,
                           height=len(rows), walls=walls, starts=starts, goals=goals)


if __name__ == '__main__':
    for map_name in MAPS:
        for scene in scenarios(Path(sys.argv[1]), map_name):
            print(json.dumps(scene))
