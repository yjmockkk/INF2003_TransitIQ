------------------------------------------------------------------------------
-- Train Station Raw SQL Queries
------------------------------------------------------------------------------

USE Transitiq;

-- ----------------------------------------------
-- Query 1: Station Search
-- ----------------------------------------------
-- Searches stations by English name, Chinese name or station code.
-- Displays the line each station belongs to, in station code order.
-- To list every station, delete the AND (...) condition below.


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
ORDER BY REGEXP_SUBSTR(s.station_code, '^[A-Za-z]+'),
    CAST(REGEXP_SUBSTR(s.station_code, '[0-9]+') AS UNSIGNED),
    s.station_code;


-- ----------------------------------------------
-- Query 2: Station Interchanges
-- ----------------------------------------------
-- Finds the other station codes that share the same English name as a selected station.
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
-- Query 3: Stations on a Line
-- ----------------------------------------------
-- Retrieves all stations on a selected line.
-- Displays the stations in numeric order of their station codes (NS2 before NS10).


SELECT s.station_code, s.station_name_english, s.station_name_chinese
FROM TrainStation AS s
INNER JOIN StationLine AS sl
ON sl.station_code = s.station_code
WHERE sl.line_code = 'NSL'
ORDER BY REGEXP_SUBSTR(s.station_code, '^[A-Za-z]+'),
    CAST(REGEXP_SUBSTR(s.station_code, '[0-9]+') AS UNSIGNED),
    s.station_code;


-- ----------------------------------------------
-- Query 4: Line Sizes and Network Share
-- ----------------------------------------------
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
-- Query 5: Interchange Stations
-- ----------------------------------------------
-- Identifies stations that sit on at least two lines.
-- Reads from the v_interchange_stations view (GROUP BY, HAVING and GROUP_CONCAT).


SELECT station_name_english, station_name_chinese, total_lines,
    station_codes, line_codes
FROM v_interchange_stations
WHERE total_lines >= 2
ORDER BY total_lines DESC, station_name_english;


-- ----------------------------------------------
-- Query 6: Line Connections
-- ----------------------------------------------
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
-- Query 7: Neighbouring Stations
-- ----------------------------------------------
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
-- Query 8: Route with the Fewest Line Changes
-- ----------------------------------------------
-- Finds routes between two stations that use the fewest line transfers.
-- Uses a recursive CTE over the v_line_links view; a line already in the path is never reused.
-- The path search stops after 5 transfers; the top 5 routes are returned.
-- Origin: NS1, destination: NE17.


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
-- Query 9: Route with the Fewest Stops
-- ----------------------------------------------
-- Finds the shortest path between two stations by number of stops.
-- Uses a three-stage recursive CTE over the StationConnection table:
--   reach spreads out from the origin, dist keeps the minimum hops per station,
--   back walks from the destination to build the path.
-- Stations are matched by name, so a line change at an interchange costs 0 stops.
-- Origin: Jurong East (NS1), destination: Punggol (NE17), search stops after 40 hops.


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
-- Query 10: Fewest Stops, Step by Step
-- ----------------------------------------------
-- Turns the shortest path from Query 9 into one row per station.
-- A CTE numbers the stations with FIND_IN_SET, then joins to itself for the previous and next station.
-- CASE labels each step as start, pass, change or arrive.
-- Self-contained: it repeats the Query 9 search, so no path needs to be pasted in.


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
),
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