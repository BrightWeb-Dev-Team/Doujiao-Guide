from PIL import Image,ImageDraw,ImageFont
im=Image.new('L',(2100,2970),255);d=ImageDraw.Draw(im)
for j in range(11):
 for i in range(8):
  if (i+j)%2==0:d.rectangle((250+i*200,385+j*200,449+i*200,584+j*200),fill=0)
d.text((1050,2750),'8 x 11    /    20 mm    /    PRINT AT 100%',font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',64),anchor='mm',fill=0)
im.save('print/镜头标定板.pdf',resolution=254,quality=98)
