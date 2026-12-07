import json, tiles
meta = {(c['site'], c['scale']): c for c in json.load(open('crops/meta.json'))}
REF = {  # site: (scale, polygon in that crop's pixels, confidence, reason)
 '01_tower_wall': ('tight', [(62,66),(350,66),(350,180),(445,180),(445,265),(375,265),(375,415),(62,415)], 'medium',
   'Road edge on the west; rear walls of the northern neighbours; the pool deck to the east is the tower\'s own; south edge at the backs of the shophouse row. The tower leans hard, so the roof is not the footprint.'),
 '02_tower_lowrise': ('tight', [(205,133),(403,170),(405,360),(178,355)], 'medium',
   'Road edges on the north and west; the red-roof hotel wall on the east; the south edge under the tower\'s own pool, where the houses start.'),
 '03_house_garden': ('tight', [(225,215),(400,215),(402,297),(225,297)], 'low',
   'White pyramid-roof house plus the garden east of it to the soi; north and south edges at the neighbouring building rows; west edge at the wall against the dark-roof house. No wall is clearly visible in the garden.'),
 '04_shophouse': ('tight', [(232,241),(286,241),(286,256),(232,256)], 'medium',
   'One unit: road edge in front, back wall of the row behind; unit width from the roof seams (about 4.4 m).'),
 '05_corner': ('tight', [(187,198),(320,198),(330,310),(187,320)], 'high',
   'Road edges on the east and south; west wall against the trees; north wall against the dark-roof building, including the yard.'),
 '06_empty': ('tight', [(197,165),(417,162),(417,428),(129,430),(129,208),(197,208)], 'high',
   'Lane and wall on the north; road on the east; wall line on the south; house rows on the west, with a notch for the house in the north-west corner.'),
 '07_carpark': ('tight', [(150,156),(335,158),(335,372),(150,372)], 'high',
   'Road edges on the north and west; the long shed is inside the lot; east wall at the tree line; south edge where the buildings with the pool begin.'),
 '08_trees': ('tight', [(187,175),(350,178),(398,195),(375,360),(167,360)], 'low',
   'Road edges east and west; buildings on the north and south. Walls are hidden by trees, so both cross edges are guesses.'),
 '09_compound': ('wide', [(60,268),(720,412),(625,800),(330,760),(170,700),(170,500),(60,470)], 'low',
   'Whole campus block: road on the north, east and west; the southern limit is a guess at the long dark building; the row houses on the west are left out. The plot is far larger than any one building.'),
 '10_narrow': ('tight', [(232,204),(278,204),(290,300),(240,300)], 'medium',
   'One long building beside the soi, about 13 m by 28 m; road edge on the east, the row houses on the west, neighbours north and south.'),
 '11_mainroad': ('tight', [(210,240),(262,203),(358,288),(325,345)], 'low',
   'The east part of the commercial row on Sukhumvit with one roof treatment, road edge in front, back wall behind. The row is many units; where one owner\'s land ends is a guess.'),
 '12_example': ('tight', [(205,225),(325,225),(333,338),(205,345)], 'low',
   'House and its tree garden between the big hall and the soi: road edges east and south; the gap beside the hall on the west; the domed-roof house plot on the north.'),
 '13_hotel': ('tight', [(118,170),(400,228),(382,368),(115,318)], 'medium',
   'The low-rise hotel block around its pool, wall to wall; the lawn to the north is left out because a path seems to divide it.'),
}
out = {}
for s, (sc, poly, conf, why) in REF.items():
    c = meta[(s, sc)]
    out[s] = dict(conf=conf, why=why, lonlat=[tiles.px_to_lonlat(c['x0'] + x, c['y0'] + y, c['z']) for x, y in poly])
json.dump(out, open('refs.json', 'w'), indent=1)
print(len(out))
