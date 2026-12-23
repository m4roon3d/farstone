"""Pulls India's businesses from Overture Maps Places into places.parquet.  usage: places.py OUT W S E N"""
import json, sys, urllib.request
import duckdb
out, w, s, e, n = sys.argv[1], *map(float, sys.argv[2:6])
rel = json.load(urllib.request.urlopen('https://stac.overturemaps.org/catalog.json'))['latest']
src = f"s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*"
db = duckdb.connect(); db.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2'")
cols = {r[0]: r[1] for r in db.execute(f"DESCRIBE SELECT * FROM read_parquet('{src}')").fetchall()}
print(rel, sorted(cols), flush=True)
status = "AND coalesce(operating_status,'open') NOT IN ('permanently_closed','closed')" if 'operating_status' in cols else ''
db.execute(f"""COPY (SELECT id, names.primary AS name, basic_category AS basic, taxonomy.primary AS kind, confidence, (bbox.ymin+bbox.ymax)/2 AS lat, (bbox.xmin+bbox.xmax)/2 AS lon,
  phones[1] AS phone, websites[1] AS web, addresses[1].freeform AS street, addresses[1].country AS country, brand.names.primary AS brand, sources[1].dataset AS source
  FROM read_parquet('{src}') WHERE bbox.xmin BETWEEN {w} AND {e} AND bbox.ymin BETWEEN {s} AND {n} AND names.primary IS NOT NULL {status}) TO '{out}' (FORMAT parquet)""")
P = f"read_parquet('{out}')"
print(db.execute(f"SELECT count(*), count(*) FILTER (country='IN'), count(*) FILTER (confidence>=.5), count(*) FILTER (confidence>=.7), count(phone) FROM {P}").fetchall())
print(db.execute(f"SELECT source, count(*) FROM {P} GROUP BY 1 ORDER BY 2 DESC").fetchall())
for c in ('basic', 'kind'): print(c, db.execute(f"SELECT {c}, count(*) c FROM {P} GROUP BY 1 ORDER BY 2 DESC LIMIT 150").fetchall())
