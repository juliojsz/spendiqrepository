from pathlib import Path
from datetime import date,timedelta
import random, math, json, zipfile
from openpyxl import Workbook,load_workbook
from openpyxl.styles import Font,PatternFill
from openpyxl.utils import get_column_letter
P=Path(__file__).parent; random.seed(731)
counts={}
def book(name,sheets):
 w=Workbook();w.remove(w.active)
 for sn,head,rows in sheets:
  s=w.create_sheet(sn);s.append(head);n=0
  for r in rows:s.append(r);n+=1
  s.freeze_panes='A2';s.auto_filter.ref=s.dimensions;s.sheet_view.showGridLines=False
  for c in s[1]:c.font=Font(bold=True,color='FFFFFF');c.fill=PatternFill('solid',fgColor='17345F')
  for i,h in enumerate(head,1):s.column_dimensions[get_column_letter(i)].width=min(42,max(16,len(str(h))+3))
  counts[name+'/'+sn]=n
 w.save(P/(name+'.xlsx'))
channels=['MODERNO','DDR','SMI','ON TRADE','VENTA DIRECTA','CEB (LS & WHS C/TIENDA)']
skus=[(str(990000+i),f'Fictional Brand {i:02d}',[750,500,1000][i%3], [12,18,9][i%3]) for i in range(1,31)]
customers=[(str(880000+i),f'Fictional Customer {i:03d}',channels[i%6]) for i in range(100)]
book('SKU_Master_Synthetic',[('SKU_MASTER',['Internal_SKU','Variant','Bottle_Size_ML'],[(a,b,c) for a,b,c,d in skus]),('SKU MAP',['SKU','Individual Variant','Volume'],[(a,b,str(c)+'ml') for a,b,c,d in skus])])
book('Customer_Channel_Master_Synthetic',[('CUSTOMER_MASTER',['Customer_ID','Customer_Name','Canonical_Channel','Mapping_Status'],[(*c,'OBSERVED_UNIQUE') for c in customers])])
book('Price_Master_Synthetic',[('PRICE_MASTER',['Internal_SKU','Variant','Bottle_Size_ML','Bottles_Per_Case','Distributor_List_Price','Diageo_GSV_List_Price','Effective_From','Effective_To','Currency','Price_Unit','Price_Channel'],[(a,b,c,d,100,120,'2023-01-01',None,'USD','CASE','ALL') for a,b,c,d in skus])])
book('COGS_Master_Synthetic',[('COGS_MASTER',['Internal_SKU','Product_Description','Bottle_Size_ML','EU_Per_Case','COGS_USD_Per_Case','COGS_USD_Per_EU','Currency','Mapping_Status'],[(a,b,c,1,60,60,'USD','PRICE_ATTRIBUTE_MATCH') for a,b,c,d in skus[:-1]])])
book('Promo_Guideline_Synthetic',[('Descuento Regular',['Channel']+[b+' '+str(c)+'ml' for a,b,c,d in skus],[['Channel']+['Desc Max']*30]+[[ch]+[.20]*30 for ch in channels])])
vol=[];val=[];ts=[];rid=0
for k in range(156):
 day=date(2023,7,3)+timedelta(weeks=k);fy=day.year+(day.month>=7);per=f'FY{fy%100:02d} P{(day.month-7)%12+1:02d}';week=day.strftime('%d/%m/%Y')
 for j,(sku,brand,size,bpc) in enumerate(skus):
  for t in range(12):
   cid,cn,ch=customers[(j*7+t)%100];base=20+(t%4)*5;kind=j%5
   depth=([.05,.10,.15][(k//4)%3] if kind==1 or k%12 in (4,5) else 0)
   if kind==4:depth=.1 if k==100 else 0
   uplift=0 if not depth else (min(.5,depth*3) if kind!=4 else .1)
   qty=round(base*(1+uplift)*(0.8 if kind==2 and k%12==6 else 1),2)
   if kind==3 and k%12 in (4,5):qty=round(qty*.9,2)
   spend=round(qty*100*depth,6);vol.append((per,week,day.isocalendar().week,ch,cid,cn,sku,brand,str(size)+'ml',qty))
   if fy>=2025 and j!=28:val.append((per,week,cid,sku,qty*120,qty*110-spend))
   if depth:
    rid+=1;ts.append((cid,sku,ch,qty,spend*50,depth,day.isoformat(),per,sku,brand,f'INV{rid}',1,'PROMO',f'R{rid}',rid))
book('Weekly_Depletions_Synthetic',[('Weekly Depletion',['Fiscal Period Name','Calendar Week','Calendar Week Number','Segment','Point Of Purchase Code','Point Of Purchase Name','SKU','Individual Variant','Volume','Depletion Volume'],vol)])
book('GSV_NSV_Synthetic',[('Financial History',['Fiscal Period Name','Calendar Week','Point Of Purchase Code','SKU','Depletion GSV','Depletion NSV'],val)])
# Consolidated Weekly Sales History (SpendIQ simplified architecture): Customer x SKU x Week volume + GSV/NSV in one source.
# Same values as the two legacy files above; GSV/NSV blank where the legacy GSV/NSV file has no row (FY24, penultimate SKU).
vmap={(r[0],r[1],r[2],r[3]):(r[4],r[5]) for r in val}
sales=[('FY'+r[0][2:4],r[0],r[1],r[2],r[3],r[4],r[5],r[6],r[7],r[8],r[9])+vmap.get((r[0],r[1],r[4],r[6]),(None,None)) for r in vol]
book('Weekly_Sales_History_Synthetic',[('Weekly Sales History',['Fiscal Year Name','Fiscal Period Name','Calendar Week','Calendar Week Number','Segment','Point Of Purchase Code','Point Of Purchase Name','SKU','Individual Variant','Volume','Depletion Volume','Depletion GSV','Depletion NSV'],sales)])
book('Trade_Spend_Synthetic',[('TRADE_SPEND',['Customer_ID','Internal_SKU','Canonical_Channel','Cases_Unique','Total_Trade_Spend_DOP','Discount_Rate','Invoice_Date','Fiscal_Period','Material','Product_Description','Invoice_ID','Invoice_Position','Condition_Code','Record_ID','Source_Row'],ts),('EDGE_CASES',['Case','Spend_DOP','Cases_Unique','Invoice_ID','Record_ID'],[('positive',1000,10,'X1','E1'),('reversal',-200,0,'X1','E2'),('second condition',100,0,'X1','E3'),('duplicate',100,0,'X1','E3')])])
plans=[];gold=[]
for j,(sku,brand,size,bpc) in enumerate(skus):
 d=[0,.05,.1,.15,.25][j%5];u=[0,.1,.3,-.1,.4][j%5];f=.2 if j%3==0 else 0;c=.25 if j%4==0 else 0;target=skus[(j+1)%30][0] if c and j!=4 else None
 base=1000;v=base*(1+u);sp=v*100*d;give=max(0,v-base)*f;can=max(0,v-base-give)*c;pre=v*(50-100*d)-base*50-give*50;valid=j not in (28,29);net=pre-can*50 if valid and (not c or target) else None
 plans.append((f'TEST-{j+1:03d}','SYNTHETIC','FY27','P01',channels[j%6],brand+' | '+sku,sku,brand,'2026-07-01','2026-07-28',d,base,v,u,sp,target,c,f,'Discount'))
 gold.append((f'TEST-{j+1:03d}',base,d,u,f,c,target,v,sp,give,can if not c or target else None,pre if valid else None,net,net/sp if net is not None and sp else None))
book('Promo_Planning_Synthetic',[('1_PROMO_PLAN',['Promo_ID','Market','Fiscal_Year','Period','Channel','SKU_Selection','Material','Brand','Start_Date','End_Date','Proposed_Discount_%','Baseline_Units','Expected_Promo_Units','Expected_Uplift_%','Planned_Trade_Spend','Cannibalized_SKU','Cannibalization_%','Forward_Buying_Risk','Promo_Mechanic'],plans)])
book('Promo_Memory_Synthetic',[('Promo Memory',['Market','FY','Period','Channel','SKU','Realized iROI','Persistent iROI','Recommended Action'],[('SYNTHETIC','FY26','P01',channels[j%6],s[0],.2,.1,'TEST') for j,s in enumerate(skus)])])
book('Expected_Results',[('Golden Absolute',['Promotion ID','Baseline EU','Depth fraction','Uplift fraction','Giveback fraction','Cannibal fraction','Target SKU','Expected EU','Spend USD','Giveback EU','Cannibal EU','Pre-cannibal GP USD','Net GP USD','Net iROI'],gold),('Edge expectations',['Test','Expected'],[('Reversal only',800),('Unique invoice cases',10),('Zero spend ROI','N.A.'),('Missing COGS','DATA REVIEW'),('One approval',1),('Duration days',28),('Baseline period EU',1000)])])
for p in P.glob('*.xlsx'):
 with zipfile.ZipFile(p) as z:assert z.testzip() is None
 w=load_workbook(p,read_only=True);assert w.sheetnames;w.close()
assert len(plans)==30 and len(vol)==56160
assert all(r[4]>=r[5] for r in val)
(P/'manifest.json').write_text(json.dumps(counts,indent=2))
print(json.dumps(counts,indent=2))
