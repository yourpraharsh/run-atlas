// World cities for search and labels, from the all-the-cities package (GeoNames, CC BY 4.0)
const c = require("all-the-cities");
const keep = c.filter(x => x.population >= 150000 || (x.country === "IN" && x.population >= 60000) || (x.featureCode && x.featureCode.startsWith("PPLC")));
const seen = new Set(), out = [];
keep.sort((a, b) => b.population - a.population);
for (const x of keep) { const k = x.name + "|" + x.country; if (seen.has(k)) continue; seen.add(k);
  out.push([x.name, x.country, +x.loc.coordinates[1].toFixed(3), +x.loc.coordinates[0].toFixed(3), Math.round(x.population / 1000)]); }
require("fs").writeFileSync(process.argv[2], JSON.stringify(out));
