"""Makes site/home/text.woff2: the letters of Bricolage Grotesque that the start needs for its buttons and labels, in one weight.

uv run --no-project --with fonttools --with brotli python -I tools/letters/text.py BricolageGrotesque.ttf site/home/text.woff2
The font comes from https://github.com/google/fonts/tree/main/ofl/bricolagegrotesque
"""
import os, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
path, to = sys.argv[1:3]
font = instantiateVariableFont(TTFont(path), {'opsz': 16, 'wdth': 100, 'wght': 650})
options = subset.Options()
# the distances between pairs of letters weigh more than a third of the file, and move nothing here by more than half a pixel
options.flavor, options.hinting, options.layout_features = 'woff2', False, ['tnum']
# who made it and under what license goes along
options.name_IDs = [0, 1, 2, 13, 14]
small = subset.Subsetter(options)
small.populate(text="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;-'!?/()ÁÂÃÀÉÊÍÓÔÕÚÇáâãàéêíóôõúç")
small.subset(font)
font.flavor = 'woff2'
font.save(to)
print(os.path.getsize(to), 'bytes')
