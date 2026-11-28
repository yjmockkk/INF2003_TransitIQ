USE Transitiq;

-- All SQL used by the train APIs (routes/train.py and routes/train_analytics.py).

-- ==============================================
-- PART A: TRAIN API (/api/train)
-- ==============================================


-- ----------------------------------------------
-- Query 1: Station Search
-- ----------------------------------------------
-- GET /api/train/stations
-- Searches stations by English name, Chinese name or station code, and optionally filters by line.
-- Displays the line each station belongs to, in station code order.
-- Optional: delete the line filter to search all lines, or delete LIMIT to return every row.


SELECT s.station_code, s.station_name_english, s.station_name_chinese,
    l.line_code, l.line_name_english, l.line_name_chinese
FROM TrainStation AS s
INNER JOIN StationLine AS sl
ON sl.station_code = s.station_code
INNER JOIN TrainLine AS l
ON l.line_code = sl.line_code
WHERE (s.station_name_english LIKE '%Bishan%'
    OR s.station_name_chinese LIKE '%Bishan%'
    OR s.station_code LIKE '%Bishan%')
AND l.line_code = 'NSL'
ORDER BY REGEXP_SUBSTR(s.station_code, '^[A-Za-z]+'),
    CAST(REGEXP_SUBSTR(s.station_code, '[0-9]+') AS UNSIGNED),
    s.station_code
LIMIT 20 OFFSET 0;


-- ----------------------------------------------
-- Query 2: Station Details
-- ----------------------------------------------
-- GET /api/train/stations/<code>
-- Retrieves one station by code, together with the lines it belongs to.


SELECT s.station_code, s.station_name_english, s.station_name_chinese,
    l.line_code, l.line_name_english, l.line_name_chinese
FROM TrainStation AS s
INNER JOIN StationLine AS sl
ON sl.station_code = s.station_code
INNER JOIN TrainLine AS l
ON l.line_code = sl.line_code
WHERE s.station_code = 'EW21';


-- ----------------------------------------------
-- Query 3: Station Interchanges
-- ----------------------------------------------
-- GET /api/train/stations/<code> (interchange_with)
-- Finds the other station codes that share the same English name as the selected station.
-- Uses a join on station name to identify interchange stations.


SELECT s2.station_code, l2.line_code, l2.line_name_english
FROM TrainStation AS s2
INNER JOIN StationLine AS sl2
ON sl2.station_code = s2.station_code
INNER JOIN TrainLine AS l2
ON l2.line_code = sl2.line_code
WHERE s2.station_name_english = 'Buona Vista'
AND s2.station_code <> 'EW21'
ORDER BY s2.station_code;


-- ----------------------------------------------
-- Query 4: Line Details
-- ----------------------------------------------
-- GET /api/train/lines/<code>
-- Retrieves one line and the number of stations it has.
-- LEFT JOIN keeps a line that has no stations.


SELECT l.line_code, l.line_name_english, l.line_name_chinese,
    COUNT(sl.station_code) AS station_count
FROM TrainLine AS l
LEFT JOIN StationLine AS sl
ON sl.line_code = l.line_code
WHERE l.line_code = 'NSL'
GROUP BY l.line_code, l.line_name_english, l.line_name_chinese;


-- ----------------------------------------------
-- Query 5: Stations on a Line
-- ----------------------------------------------
-- GET /api/train/lines/<code>/stations
-- Checks that the line exists, then lists its stations.
-- Displays the stations in numeric order of their station codes (NS2 before NS10).


SELECT 1
FROM TrainLine
WHERE line_code = 'NSL';

SELECT s.station_code, s.station_name_english, s.station_name_chinese
FROM TrainStation AS s
INNER JOIN StationLine AS sl
ON sl.station_code = s.station_code
WHERE sl.line_code = 'NSL'
ORDER BY REGEXP_SUBSTR(s.station_code, '^[A-Za-z]+'),
    CAST(REGEXP_SUBSTR(s.station_code, '[0-9]+') AS UNSIGNED),
    s.station_code;


-- ----------------------------------------------
-- Query 6: Create Station
-- ----------------------------------------------
-- POST /api/train/stations
-- Inserts a new station and assigns it to an existing line, in one transaction.
-- Fails if the station code already exists or the line does not exist.


START TRANSACTION;

INSERT INTO TrainStation (station_code, station_name_english, station_name_chinese)
VALUES ('ZZ1', 'Test Station', '测试站');

INSERT INTO StationLine (line_code, station_code)
VALUES ('NSL', 'ZZ1');

SELECT station_code, station_name_english, station_name_chinese
FROM TrainStation
WHERE station_code = 'ZZ1';

ROLLBACK;


-- ----------------------------------------------
-- Query 7: Create Line
-- ----------------------------------------------
-- POST /api/train/lines
-- Inserts a new train line. The line code must be unique.


START TRANSACTION;

INSERT INTO TrainLine (line_code, line_name_english, line_name_chinese)
VALUES ('TST', 'Test Line', '测试线');

SELECT line_code, line_name_english, line_name_chinese
FROM TrainLine
WHERE line_code = 'TST';

ROLLBACK;


-- ----------------------------------------------
-- Query 8: Update Station
-- ----------------------------------------------
-- PUT /api/train/stations/<code>
-- Checks that the station exists, updates its names, and optionally moves it to another line.


START TRANSACTION;

SELECT 1
FROM TrainStation
WHERE station_code = 'NS1';

UPDATE TrainStation
SET station_name_english = 'Jurong East', station_name_chinese = '裕廊东'
WHERE station_code = 'NS1';

DELETE FROM StationLine
WHERE station_code = 'NS1';

INSERT INTO StationLine (line_code, station_code)
VALUES ('NSL', 'NS1');

ROLLBACK;


-- ----------------------------------------------
-- Query 9: Update Line
-- ----------------------------------------------
-- PUT /api/train/lines/<code>
-- Updates a line's English and Chinese names. The line must exist.


START TRANSACTION;

UPDATE TrainLine
SET line_name_english = 'North South Line', line_name_chinese = '南北线'
WHERE line_code = 'NSL';

SELECT 1
FROM TrainLine
WHERE line_code = 'NSL';

ROLLBACK;


-- ----------------------------------------------
-- Query 10: Delete Station
-- ----------------------------------------------
-- DELETE /api/train/stations/<code>
-- Removes a station's line assignments first, then the station itself.


START TRANSACTION;

DELETE FROM StationLine
WHERE station_code = 'NS1';

DELETE FROM TrainStation
WHERE station_code = 'NS1';

ROLLBACK;


-- ----------------------------------------------
-- Query 11: Delete Line
-- ----------------------------------------------
-- DELETE /api/train/lines/<code>
-- Deletes a line. The foreign key blocks this (error 1451) while stations still belong to it.
-- The example creates an empty line and deletes it, which succeeds.
-- To see the block, change 'TST' to 'NSL' in the DELETE.


START TRANSACTION;

INSERT INTO TrainLine (line_code, line_name_english, line_name_chinese)
VALUES ('TST', 'Test Line', '测试线');

DELETE FROM TrainLine
WHERE line_code = 'TST';

ROLLBACK;


-- ==============================================
-- PART B: TRAIN ANALYTICS API (/api/train/analytics)
-- ==============================================


-- ----------------------------------------------
-- Query 12: Line Sizes and Network Share
-- ----------------------------------------------
-- GET /api/train/analytics/line-sizes
-- Counts the stations on each line and calculates its share of the network.
-- Uses window functions: SUM() OVER () for the network total and RANK() OVER for the size rank.
-- LEFT JOIN keeps lines that have no stations.


SELECT l.line_code, l.line_name_english,
    COUNT(sl.station_code) AS total_stations,
    ROUND(100 * COUNT(sl.station_code) / SUM(COUNT(sl.station_code)) OVER (), 1) AS pct_of_network,
    RANK() OVER (ORDER BY COUNT(sl.station_code) DESC) AS size_rank
FROM TrainLine AS l
LEFT JOIN StationLine AS sl
ON l.line_code = sl.line_code
GROUP BY l.line_code, l.line_name_english
ORDER BY size_rank, l.line_code;


-- ----------------------------------------------
-- Query 13: Interchange Stations
-- ----------------------------------------------
-- GET /api/train/analytics/interchanges
-- Identifies stations that sit on at least two lines (min_lines, default 2).
-- Reads from the v_interchange_stations view.


SELECT station_name_english, station_name_chinese, total_lines,
    station_codes, line_codes
FROM v_interchange_stations
WHERE total_lines >= 2
ORDER BY total_lines DESC, station_name_english;


-- ----------------------------------------------
-- Query 14: Line Connections
-- ----------------------------------------------
-- GET /api/train/analytics/line-connections
-- Finds each pair of lines that connect and the interchange stations they share.
-- Uses a self-join on station name; b.line_code > a.line_code stops each pair appearing twice.


SELECT a.line_code AS line_a, b.line_code AS line_b,
    COUNT(DISTINCT s1.station_name_english) AS shared_interchanges,
    GROUP_CONCAT(DISTINCT s1.station_name_english
        ORDER BY s1.station_name_english SEPARATOR ', ') AS interchange_stations
FROM StationLine AS a
INNER JOIN TrainStation AS s1
ON s1.station_code = a.station_code
INNER JOIN TrainStation AS s2
ON s2.station_name_english = s1.station_name_english
AND s2.station_code <> s1.station_code
INNER JOIN StationLine AS b
ON b.station_code = s2.station_code
AND b.line_code > a.line_code
GROUP BY a.line_code, b.line_code
ORDER BY shared_interchanges DESC, line_a, line_b;


-- ----------------------------------------------
-- Query 15: Neighbouring Stations
-- ----------------------------------------------
-- GET /api/train/analytics/stations/<code>/neighbours
-- Finds the previous and next station on the same line for a selected station.
-- Uses LAG and LEAD window functions over each line, in a derived table.


SELECT line_code, station_code, station_name_english,
    previous_station, next_station
FROM (
    SELECT sl.line_code, s.station_code, s.station_name_english,
        LAG(s.station_name_english) OVER line_order AS previous_station,
        LEAD(s.station_name_english) OVER line_order AS next_station
    FROM TrainStation AS s
    INNER JOIN StationLine AS sl
    ON s.station_code = sl.station_code
    WINDOW line_order AS (
        PARTITION BY sl.line_code
        ORDER BY REGEXP_SUBSTR(s.station_code, '^[A-Za-z]+'),
            CAST(REGEXP_SUBSTR(s.station_code, '[0-9]+') AS UNSIGNED)
    )
) AS ordered_stations
WHERE station_code = 'NS17';


-- ----------------------------------------------
-- Query 16: Route with the Fewest Line Changes
-- ----------------------------------------------
-- GET /api/train/analytics/route
-- Finds routes between two stations that use the fewest line transfers.
-- Uses a recursive CTE over the v_line_links view; a line already in the path is never reused.
-- The search stops after 5 transfers; the top 5 routes are returned.
-- Origin: NS1, destination: NE17. The API first checks that both stations exist (first SELECT).


SELECT station_code, station_name_english, line_code
FROM v_station_details
WHERE station_code IN ('NS1', 'NE17');


WITH RECURSIVE paths AS (
    SELECT line_code, 0 AS transfers, CAST(line_code AS CHAR(255)) AS path
    FROM StationLine
    WHERE station_code = 'NS1'

    UNION ALL

    SELECT links.to_line, paths.transfers + 1,
        CONCAT(paths.path, ' > ', links.to_line)
    FROM paths
    INNER JOIN v_line_links AS links
    ON links.from_line = paths.line_code
    WHERE CONCAT(' > ', paths.path, ' > ') NOT LIKE CONCAT('% > ', links.to_line, ' > %')
    AND paths.transfers < 5
)
SELECT transfers, path
FROM paths
WHERE line_code = (
    SELECT line_code FROM StationLine WHERE station_code = 'NE17'
)
ORDER BY transfers, path
LIMIT 5;


-- ----------------------------------------------
-- Query 17: Route with the Fewest Stops
-- ----------------------------------------------
-- GET /api/train/analytics/shortest-route
-- Finds the shortest path between two stations by number of stops.
-- Three-stage recursive CTE over StationConnection: reach spreads out from the origin,
-- dist keeps the minimum hops per station, back walks from the destination to build the path.
-- Stations are matched by name, so a line change at an interchange costs 0 stops.
-- Origin: Jurong East (NS1), destination: Punggol (NE17), search stops after 40 hops.
-- The API first looks up the station name for each code (first SELECT).


SELECT station_code, station_name_english
FROM TrainStation
WHERE station_code IN ('NS1', 'NE17');


WITH RECURSIVE
reach AS (
    SELECT CAST('Jurong East' AS CHAR(100)) AS station_name, 0 AS hops
    UNION
    SELECT g.to_name, r.hops + 1
    FROM reach AS r
    INNER JOIN StationConnection AS g ON g.from_name = r.station_name
    WHERE r.hops < 40
),
dist AS (
    SELECT station_name, MIN(hops) AS hops FROM reach GROUP BY station_name
),
back AS (
    SELECT station_name, hops, CAST(station_name AS CHAR(2000)) AS path
    FROM dist
    WHERE station_name = 'Punggol'
    UNION ALL
    SELECT g.to_name, b.hops - 1, CONCAT(g.to_name, ',', b.path)
    FROM back AS b
    INNER JOIN StationConnection AS g ON g.from_name = b.station_name
    INNER JOIN dist AS d ON d.station_name = g.to_name AND d.hops = b.hops - 1
)
SELECT path
FROM back
WHERE hops = 0
ORDER BY path
LIMIT 1;


-- ----------------------------------------------
-- Query 18: Fewest Stops, Step by Step
-- ----------------------------------------------
-- GET /api/train/analytics/shortest-route (steps)
-- Turns the shortest path from Query 17 into one row per station.
-- A CTE numbers the stations with FIND_IN_SET, then joins to itself for the previous and next station.
-- CASE labels each step as start, pass, change or arrive.
-- Self-contained: it repeats the Query 17 search, so no path needs to be pasted in.


WITH RECURSIVE
reach AS (
    SELECT CAST('Jurong East' AS CHAR(100)) AS station_name, 0 AS hops
    UNION
    SELECT g.to_name, r.hops + 1
    FROM reach AS r
    INNER JOIN StationConnection AS g ON g.from_name = r.station_name
    WHERE r.hops < 40
),
dist AS (
    SELECT station_name, MIN(hops) AS hops FROM reach GROUP BY station_name
),
back AS (
    SELECT station_name, hops, CAST(station_name AS CHAR(2000)) AS path
    FROM dist
    WHERE station_name = 'Punggol'
    UNION ALL
    SELECT g.to_name, b.hops - 1, CONCAT(g.to_name, ',', b.path)
    FROM back AS b
    INNER JOIN StationConnection AS g ON g.from_name = b.station_name
    INNER JOIN dist AS d ON d.station_name = g.to_name AND d.hops = b.hops - 1)
,
best AS (
    SELECT path FROM back WHERE hops = 0 ORDER BY path LIMIT 1
),
stops AS (
    SELECT FIND_IN_SET(station_name_english, (SELECT path FROM best)) AS step,
        station_name_english,
        MIN(station_name_chinese) AS station_name_chinese,
        GROUP_CONCAT(station_code ORDER BY station_code) AS station_codes
    FROM TrainStation
    WHERE FIND_IN_SET(station_name_english, (SELECT path FROM best)) > 0
    GROUP BY station_name_english
)
SELECT s.step, s.station_name_english, s.station_name_chinese, s.station_codes,
    leg_in.line_code AS arrive_line,
    leg_out.line_code AS depart_line,
    CASE
        WHEN leg_in.line_code IS NULL THEN 'start'
        WHEN leg_out.line_code IS NULL THEN 'arrive'
        WHEN leg_in.line_code <> leg_out.line_code THEN 'change'
        ELSE 'pass'
    END AS action
FROM stops AS s
LEFT JOIN stops AS prev ON prev.step = s.step - 1
LEFT JOIN StationConnection AS leg_in
    ON leg_in.from_name = prev.station_name_english AND leg_in.to_name = s.station_name_english
LEFT JOIN stops AS nxt ON nxt.step = s.step + 1
LEFT JOIN StationConnection AS leg_out
    ON leg_out.from_name = s.station_name_english AND leg_out.to_name = nxt.station_name_english
ORDER BY s.step;