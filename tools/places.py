"""Fetches India's businesses from the latest Overture Maps Places release.  usage: places.py OUT.parquet"""
import time, json, sys, urllib.request
import duckdb
out = sys.argv[1]
def latest():
    for wait in (20, 60, 120, 240, 0):  # shared build machines are sometimes told to slow down (429)
        try: return json.load(urllib.request.urlopen(urllib.request.Request('https://stac.overturemaps.org/catalog.json', headers={'user-agent': 'farstone (github.com/m4roon3d/farstone)'}), timeout=60))['latest']
        except OSError as e:
            if not wait: raise
            print(f'{e}, trying again in {wait} s', flush=True); time.sleep(wait)
rel = latest()
db = duckdb.connect(); db.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2'")
# confidence is Overture's own score that a place exists; vague categories have to clear a higher bar
db.execute(f"""COPY (
  SELECT names.primary AS name, basic_category AS basic, taxonomy.primary AS kind, confidence AS conf, (bbox.ymin+bbox.ymax)/2 AS lat, (bbox.xmin+bbox.xmax)/2 AS lon,
         phones[1] AS phone, websites[1] AS web, addresses[1].freeform AS street
  FROM read_parquet('s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*')
  WHERE bbox.xmin BETWEEN 68 AND 97.6 AND bbox.ymin BETWEEN 6.4 AND 37.2 AND addresses[1].country = 'IN' AND names.primary IS NOT NULL
    AND coalesce(operating_status, 'open') NOT IN ('permanently_closed', 'closed') AND taxonomy.primary IS NOT NULL
    AND confidence >= CASE WHEN taxonomy.primary IN ('shopping', 'professional_service', 'education', 'financial_service', 'travel_service') THEN .7 ELSE .5 END
  ORDER BY conf DESC) TO '{out}' (FORMAT parquet)""")
print('Overture', rel, f"{db.execute(f'SELECT count(*) FROM read_parquet({out!r})').fetchone()[0]:,} places")
