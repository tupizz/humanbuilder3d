"""Fetches the chosen trials of the CMU database (BVH conversion by B. Hahne). python3 -I get_cmu.py <folder>"""
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

FROM = 'https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data'
TRIALS = {
    '104': '02 09 10 37 48 53 54 55 56 57 01 04 06 08 22 19', '127': '03 04 05 06 17 18 19 20', '16': '08 57 35 36 45 46 55 56 15 16 21 22 31 32 47 58 33 34',
    '115': '01 02 03 04 05 06 07 08 09 10', '69': '01 02 68 69 70 71 72 73 74 75', '26': '01 09 10 11', '111': '17 18 23 24 27 31 34 36', '113': '07 19 20',
    '114': '07 08 09', '13': '35 36 37 38 29', '14': '21 22 23', '83': '27 28 29 30 31 32 34 35', '35': '01 02 17 18 19 20 21 22 23 24 25 26',
    '09': '01 02 03 04 05 06 07 08 09 10 11', '64': '26 27 28', '80': '08', '123': '01 02', '02': '01 03', '38': '01 03', '141': '01 02',
    '143': '01 02 03', '49': '02', '22': '14', '77': '10', '74': '07 08', '81': '05 06', '45': '01', '62': '18 19 20 21', '78': '06', '102': '05',
    # walks of other people, looked at for a first step or a stop
    '05': '01', '06': '01', '07': '01 02 03 12', '08': '01 02 03', '10': '04', '12': '01 02 03', '17': '01 08', '29': '01', '32': '01', '36': '01 02', '37': '01', '39': '01 02 12',
    '43': '01', '46': '01', '47': '01', '55': '01', '56': '01', '82': '08 11 12', '91': '01 17', '93': '07', '105': '01 10', '120': '20', '132': '46', '136': '21', '137': '25', '139': '21 28',
    # made for it: start and stop, sudden stops; and what is lifted
    '131': '01 02 09 12', '133': '11 12 13', '134': '12 13 14', '128': '05 06 07 08', '23': '14', '70': '01 03 10', '79': '25 93',
}


def get(job):
    subject, trial = job
    name = f'{subject}_{trial}.bvh'
    path = os.path.join(sys.argv[1], name)
    if os.path.exists(path):
        return
    for _ in range(3):
        try:
            data = urllib.request.urlopen(f'{FROM}/{int(subject):03d}/{name}', timeout=40).read()
            open(path, 'wb').write(data)
            return
        except Exception as e:
            error = e
    return f'{name} {error}'


with ThreadPoolExecutor(8) as pool:
    print([m for m in pool.map(get, [(s, t) for s, ts in TRIALS.items() for t in ts.split()]) if m])
