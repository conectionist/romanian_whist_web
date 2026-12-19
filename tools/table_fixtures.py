#!/usr/bin/env python3
"""Write the web app's own look fixtures of a table, in tests/look/fixtures.

    python3 tools/table_fixtures.py

    table-2-players    the server's 3-player table with its third seat taken away: the same round, trick and
                       hand, with Ana leading. The server's look fixtures have tables of 3 to 6 players.
    table-bidding-8    the server's round of 8 a moment earlier: you bid last, with nine bids of which one is
                       not allowed, and there is no trump.
    table-trick-4,     the server's 4-player and 6-player tables with your card down too: a full trick, waiting to
    table-trick-6      be cleared.
    table-forehead-3,  the opening of a Forehead round at a table of 3, 4, 5 and 6 players: nobody has bid, you see the card
    table-forehead-open,  of each of the others and not your own, and the notice that opens the round is up.
    table-forehead-5,
    table-forehead-6

The files it writes are committed.
"""

import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SERVER = ROOT / 'libs' / 'romanian_whist_server' / 'protocol' / 'look'
OUT = ROOT / 'tests' / 'look' / 'fixtures'

DROPPED = 2


def source(name):
    return json.loads((SERVER / f'{name}.json').read_text())


def without_third(seats):
    return [seat for index, seat in enumerate(seats) if index != DROPPED]


def two_players():
    fixture = source('table-3-players')
    state = fixture['state']

    state['table']['seats'] = without_third(state['table']['seats'])
    state['table']['settings']['seats'] = without_third(state['table']['settings']['seats'])

    snapshot = state['snapshot']
    snapshot['seats'] = without_third(snapshot['seats'])
    # The bids that are in are the two that are left, and each seat's place in the bidding is its rank among them.
    order = sorted(range(len(snapshot['seats'])), key=lambda index: snapshot['seats'][index]['bidOrder'])
    for rank, index in enumerate(order, start=1):
        snapshot['seats'][index]['bidOrder'] = rank
    snapshot['bets'] = {'placed': 2, 'sum': sum(seat['bet'] for seat in snapshot['seats'])}
    snapshot['table']['cards'] = [played for played in snapshot['table']['cards'] if played['seat'] != DROPPED]

    for round_ in state['history']:
        round_['seats'] = without_third(round_['seats'])
    if state['lastTrick'] is not None:
        state['lastTrick']['cards'] = [played for played in state['lastTrick']['cards'] if played['seat'] != DROPPED]

    return fixture


def bidding_8():
    fixture = source('hand-8-cards')
    state = fixture['state']
    snapshot = state['snapshot']
    bids = {1: 3, 2: 2, 3: 1}
    tricks = snapshot['round']['tricks']
    # The bid that would make them add up to the round's tricks.
    forbidden = tricks - sum(bids.values())

    snapshot['phase'] = 'betting'
    snapshot['round']['trick'] = 0
    snapshot['bets'] = {'placed': len(bids), 'sum': sum(bids.values())}
    snapshot['forbiddenBet'] = forbidden
    snapshot['table'] = {'cards': [], 'leadSuit': None, 'ledBy': snapshot['round']['leader']}
    for index, seat in enumerate(snapshot['seats']):
        seat['bet'] = bids.get(index)
        seat['cards'] = tricks
        seat['won'] = 0
    state['prompt'] = {
        'deadline': None, 'first': False, 'forbidden': forbidden, 'hand': snapshot['seats'][0]['hand'],
        'id': 1, 'kind': 'bet', 'max': tricks, 'roundType': snapshot['round']['type'],
    }
    return fixture


def full_trick(name):
    fixture = source(name)
    state = fixture['state']
    snapshot = state['snapshot']
    card = state['prompt']['hand'][state['prompt']['legal'][0]]

    snapshot['table']['cards'].append({'card': card, 'seat': 0, 'winning': False})
    you = snapshot['seats'][0]
    you['hand'] = [held for held in you['hand'] if held != card]
    you['cards'] = len(you['hand'])
    snapshot['active'] = None
    state['prompt'] = None
    return fixture


# The cards the others hold to their foreheads, from the seat after yours.
FOREHEAD_CARDS = ['KH', 'JC', '9S', 'QS', '8D', 'AC']


def forehead_opening(players):
    fixture = source(f'table-{players}-players')
    state = fixture['state']
    snapshot = state['snapshot']
    count = snapshot['round']['count']

    snapshot['round'] = {'count': count, 'index': count - 2, 'leader': 1, 'trick': 0, 'tricks': 1, 'trump': 'QD', 'type': 'forehead'}
    snapshot['phase'] = 'betting'
    snapshot['active'] = None
    snapshot['bets'] = {'placed': 0, 'sum': 0}
    snapshot['forbiddenBet'] = None
    snapshot['table'] = {'cards': [], 'leadSuit': None, 'ledBy': 1}
    for index, seat in enumerate(snapshot['seats']):
        seat['bet'] = None
        seat['bidOrder'] = (index - 1) % players + 1
        seat['cards'] = 1
        seat['won'] = 0
        seat['roundScore'] = 0
        seat.pop('hand', None)
        if index > 0:
            seat['hand'] = [FOREHEAD_CARDS[index - 1]]
    state['prompt'] = None
    state['lastTrick'] = None
    state['history'] = []
    return fixture


def write(name, fixture):
    fixture['shot'] = {'file': f'{name}.png', 'width': 1920, 'height': 1080, 'view': 'window'}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f'{name}.json').write_text(json.dumps(fixture, indent=2, sort_keys=True) + '\n')
    print(f'wrote {name}.json')


def main():
    write('table-2-players', two_players())
    write('table-bidding-8', bidding_8())
    write('table-trick-4', full_trick('table-4-players'))
    write('table-trick-6', full_trick('table-6-players'))
    for players in (3, 5, 6):
        write(f'table-forehead-{players}', forehead_opening(players))
    write('table-forehead-open', forehead_opening(4))


if __name__ == '__main__':
    main()
