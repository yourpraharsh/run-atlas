export const EXTRACT_PROMPT = `You are reading screenshots from a running app (Strava, Apple Fitness or Health, Garmin Connect, Nike Run Club, Coros, adidas Running or similar). All images show ONE run. They may come in any order: a summary, a route map, a heart-rate screen, a splits screen and so on. Combine what they show into one answer.

Reply with ONLY one JSON object: no markdown, no comments, no text before or after it. Use null for anything that is not visible. Never invent a value.

Keys:
- is_run: true if these are screenshots of a run, walk or similar workout summary, else false
- app: the app's name if you can tell (for example "Strava" or "Apple Fitness"), else null
- title: the activity title, else null
- date: "YYYY-MM-DD", only if an absolute date is visible
- start_time: "HH:MM" in 24-hour time, if a start time is shown
- distance_km: number; convert miles (1 mi = 1.609344 km)
- duration_sec: whole seconds; moving time if shown, otherwise workout or elapsed time (0:47:23 is 2843)
- avg_pace_sec_per_km: whole seconds per km; convert min/mi
- avg_hr, max_hr, min_hr: numbers in bpm
- hr_series: 20 to 60 heart-rate values in bpm, in order from the start of the run to the end, read off a heart-rate graph if one is shown, else []
- hr_zones: [{"zone": 1, "label": "Zone 1", "range": "<130 bpm", "minutes": 4.5, "percent": 9}] if a heart-rate zones breakdown is shown, else []. Use null for a value that isn't shown
- elapsed_sec: whole seconds of elapsed time, only if it is shown separately from moving time
- avg_power_w: number, if shown
- elevation_gain_m: number in metres; convert feet
- cadence_spm: number
- calories: total kcal if shown, otherwise active kcal
- splits: [{"km": 1, "pace_sec_per_km": 315, "hr": 152}] only if a splits table is visible, else []. For per-mile splits convert each pace to per km and add "unit": "mi"
- location: {"place", "city", "country", "lat", "lng", "confidence", "evidence"}. place is the most specific named area (park, lake, neighbourhood, road) from map labels or location text such as "Bengaluru, Karnataka" under the title; city and country in English; lat and lng your best estimate of the centre of the route; confidence is "high", "medium", "low" or "none" (use "none" with null place, city, lat and lng when nothing identifies the place); evidence is a few words on what you used
- start_point: [x, y], where the route's start marker (often a green dot) is in the map image, as fractions of that image's width and height, or null
- finish_near_start: true if the route's finish marker sits at or next to its start marker, else false
- laps: how many times the same loop is repeated if you can tell, else 1
- map_image: the number of the image that shows the route map, counting the first image as 1, or null if none does
- map_box: {"x", "y", "w", "h"}, the route map's box in that image as fractions of its width and height, or null if there is no map

The format, with made-up values:
{"is_run":true,"app":"Strava","title":"Morning Run","date":"2026-03-14","start_time":"06:12","distance_km":8.02,"duration_sec":2655,"avg_pace_sec_per_km":331,"avg_hr":151,"max_hr":172,"elevation_gain_m":36,"cadence_spm":170,"calories":540,"splits":[{"km":1,"pace_sec_per_km":335,"hr":140}],"min_hr":96,"hr_series":[112,138,149,152,155,160],"hr_zones":[{"zone":2,"label":"Zone 2","range":"120-140 bpm","minutes":11.2,"percent":25}],"elapsed_sec":null,"avg_power_w":null,"start_point":[0.62,0.28],"finish_near_start":true,"laps":1,"map_image":1,"location":{"place":"Cubbon Park","city":"Bengaluru","country":"India","lat":12.9763,"lng":77.5929,"confidence":"high","evidence":"map label"},"map_box":{"x":0,"y":0.05,"w":1,"h":0.45}}`;

export const TRACE_PROMPT = `This is a screenshot from a running app showing a run's route drawn on a map.

Reply with ONLY one JSON object: no markdown, no comments, no text before or after it.

Keys:
- route_points: 30 to 80 points tracing the drawn route line, in order from the start marker (often a green dot) to the finish. Follow the line closely and put a point at every turn and corner, so the shape matches exactly. Each point is [x, y] as fractions of the image width (x, from the left) and height (y, from the top), rounded to 3 decimals. Use [] if no route line is drawn
- finish_near_start: true if the finish marker sits at or next to the start marker, else false
- laps: how many times the same loop is repeated if you can tell, else 1

The format, with made-up values:
{"route_points":[[0.412,0.301],[0.430,0.287],[0.455,0.280]],"finish_near_start":true,"laps":1}`;

export function placesPrompt(query, near) {
  const q = String(query || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const n = String(near || "").replace(/\s+/g, " ").trim().slice(0, 80);
  return `A runner is searching for where they ran: "${q}".${n ? ` They are probably in or near ${n}.` : ""}
List up to 5 real places that match: landmarks, malls, parks, lakes, stadiums, campuses, roads, neighbourhoods or cities. Put the most likely first, and prefer places${n ? ` in or near ${n}` : " people commonly mean"}.
Reply with ONLY one JSON object: no markdown, no comments, no other text.
The format, with made-up values:
{"results":[{"name":"Sree Kanteerava Stadium","area":"Sampangi Rama Nagar","city":"Bengaluru","country":"India","lat":12.9698,"lng":77.5927}]}
Only list places you are confident exist. Give the coordinates of the place itself (its main entrance or centre), as precisely as you can; never the city centre. If nothing real matches, reply {"results":[]}.`;
}
