# INF2003_TransitIQ

Repository for the INF2003 Database Systems group project.

TransitIQ organises Singapore bus and train information. Structured reference data (bus stops, services, routes, train stations and lines) is stored in **MySQL**. Time-based data (station crowd density, train service alerts and bus arrival snapshots) is loaded from the included sample data into **MongoDB**. A **Flask** backend exposes JSON endpoints and serves the TransitIQ API tester and station crowd dashboard. The app uses bundled LTA datasets and runs without an LTA API key.

## 1. Prerequisites

- Python 3 installed
- MySQL Server 8.0 or 8.4 installed and running locally
- A MySQL client such as Workbench, DBeaver, or the `mysql` command-line client
- MongoDB Community Server installed and running. MongoDB Compass is optional.
- The bus JSON datasets present in `datasets/mysql/bus/`
- The train CSV datasets present in `datasets/mysql/train/csv/`

---

## 2. Install the Python packages

Run these commands from the project root. Use the same Python interpreter to install the packages, run the import scripts, and start Flask.

### Optional virtual environment on macOS and Linux

```bash
python3 -m venv .venv
source .venv/bin/activate
```

On Debian or Ubuntu, if `venv` is unavailable, install the `python3-venv` package and try again.

### Install and verify

These commands work on Windows, macOS, and Linux:

```bash
python -m pip install -r requirements.txt
python -c "import flask, mysql.connector, dotenv, pymongo; print('ok')"
```

This installs Flask, `mysql-connector-python`, `python-dotenv`, and `pymongo`.
The second command prints `ok` if all four packages are available.

If `python` is unavailable, use `python3` on macOS or Linux, or `py` on Windows if the Python launcher is installed.

---

## 3. Configure your database connections

### 3.1 Create your own `.env` file

Create `backend/.env` from the example in the project root:

```bash
# macOS and Linux
cp backend/.env.example backend/.env
```

```powershell
# Windows PowerShell
Copy-Item backend/.env.example backend/.env
```

Open `backend/.env` and enter the details of your local servers.
 
```
# MySQL (used by the Flask backend)
DB_HOST=your_mysql_host
DB_PORT=your_mysql_port
DB_USER=your_mysql_username
DB_PASSWORD=your_mysql_password
DB_NAME=Transitiq

# MongoDB (used by Flask and the sample importers)
MONGO_URI=mongodb://localhost:27017/
MONGO_DB=TransitIQ
```

Set `DB_PORT` to your MySQL port as a number. If you change `.env` while the server is running, stop the server with `Ctrl+C` and start it again.

---

## 4. Set up MySQL

Install MySQL from the [official MySQL installation guide](https://dev.mysql.com/doc/refman/8.4/en/installing.html), then start the server.

- **macOS:** If you installed the official package, start MySQL from its settings pane. If you installed it with Homebrew, run `brew services start mysql@8.4` for the `mysql@8.4` formula or use the formula name shown by `brew services list`.
- **Linux:** On systemd installations, run `sudo systemctl start mysql` on Debian or Ubuntu, or `sudo systemctl start mysqld` on RPM-based distributions. [MySQL systemd guide](https://dev.mysql.com/doc/refman/8.4/en/using-systemd.html)
- **Windows:** Start the MySQL service configured by your installer using the Services app.

### 4.1 Create the database and tables

The import scripts do not create tables. They must exist before either script runs.

1. Connect to MySQL using MySQL Workbench, DBeaver, or the `mysql` command-line client.
2. Execute `database/sql/create_database.sql` to create the `Transitiq` database.
3. Execute `database/sql/bus_schema.sql` and `database/sql/train_schema.sql`.

If you use the `mysql` command-line client, launch it from the project root.
At the `mysql>` prompt, run the same files in order:

```sql
SOURCE database/sql/create_database.sql;
SOURCE database/sql/bus_schema.sql;
SOURCE database/sql/train_schema.sql;
```

The files in `database/sql/reference/` contain example queries and can be skipped during setup.

Verify that the tables were created:

```sql
USE Transitiq;
SHOW TABLES;
```

The database should contain these seven tables:
- `BusStop`
- `BusService`
- `BusRoute`
- `TrainLine`
- `TrainStation`
- `StationLine`
- `StationConnection`

`StationConnection` is created empty by `train_schema.sql`. It stores a copy of the station-to-station connections defined by the view `v_name_graph`, so route lookups are fast. It is filled in section 4.5, after the train data has been imported.

### 4.2 Verify the bus and train dataset files

Ensure that the following bus and train datasets are available:

```
datasets/mysql/bus/
├── BusRoutes.json
├── BusServices.json
└── BusStops.json

datasets/mysql/train/csv/
├── train_stations.csv
└── train_lines.csv

datasets/mysql/train/excel/
├── Train Station Codes and Chinese Names.xls
└── Train Line Codes.xlsx

datasets/mongodb/sample_data/
├── BusArrival.zip
├── StationCrowdDensity.json
└── TrainServiceAlert.json
```

CSV files must be saved as **CSV UTF-8 (Comma delimited)** so that special characters and Chinese station names load correctly.

`bus_import.py` reads the bus JSON datasets saved in `datasets/mysql/bus/`. Keep the exact filenames shown above.

### 4.3 Check the MySQL connection settings in the import scripts

The import scripts use these local database settings:

```
host="localhost"
port=3306
user="root"
database="Transitiq"
```

**Change `host`, `port` or `user` in the scripts if your MySQL setup differs.**

These settings are separate from `backend/.env`, which is used by the Flask backend. Make sure both point at the same MySQL server.

### 4.4 Run the import scripts

From the project root, run both import scripts:

```
python database/scripts/bus_import.py
python database/scripts/train_import.py
```

Enter your MySQL password when prompted each time. The bus and train scripts populate separate tables and can be run in either order.

### Bus Import Process
Ensure the three JSON files are available in `datasets/mysql/bus/`.

From the project root, run:

    python database/scripts/bus_import.py

Enter your MySQL password when prompted.

The bus import script performs the following operations:

1. Loads and checks the three local JSON datasets.
2. Connects to the `Transitiq` MySQL database.
3. Clears existing records in the order:
   `BusRoute` → `BusService` → `BusStop`.
4. Imports records in the order:
   `BusStop` → `BusService` → `BusRoute`.
5. Checks required fields, numeric values and foreign-key references.
6. Skips invalid records and displays the reasons.
7. Commits the import and displays the final row counts. MySQL errors trigger a rollback.

The import order is important because `BusService` references `BusStop`, while `BusRoute` references both `BusService` and `BusStop`.

The script uses `ON DUPLICATE KEY UPDATE` to handle records with existing primary keys.

<b>Important:</b> Each execution performs a fresh import by clearing and repopulating the bus tables. Any existing bus records, including manually added test data, will be removed. Back up important data before running the script. The train tables are not intentionally cleared by the bus importer.

### Bus Import Results
The following results were obtained from a successful import:

| Table | Source records | Records processed | Records skipped |
|---|---|---|---|
| BusStop | 5210 | 5210 | 0 |
| BusService | 805 | 802 | 3 |
| BusRoute | 26972 | 26972 | 0 |
| Total | 32987 | 32984 | 3 |

Three bus services (291, 293 and 307) were skipped because the data returned missing `OriginCode` and `DestinationCode` values.

These records could not satisfy the NOT NULL and foreign-key constraints defined in the `BusService` table.

The final MySQL database counts after the fresh import were:

    BusStop: 5210 total rows
    BusService: 802 total rows
    BusRoute: 26972 total rows

#### Train import process

`train_import.py` reads the converted train CSV datasets and populates the `TrainLine`, `TrainStation` and `StationLine` tables. The expected output is:

```
TrainLine records processed: 11
TrainStation records processed: 213
StationLine records processed: 213
Import completed successfully!
```

Check these counts against the actual output when you run the script. The train importer updates existing keys rather than duplicating them. The bus importer clears and reloads its three tables, including any manually created bus records.

### 4.5 Create the train views and fill `StationConnection`

Do this after the train import in section 4.4, because the views read the imported train tables.

1. Execute `database/sql/train_view.sql` in MySQL Workbench or DBeaver. This creates the train views (including `v_name_graph`, which defines the station-to-station connections), then empties `StationConnection` and refills it from `v_name_graph`.
2. Check that the table was filled and matches the view:

```sql
USE Transitiq;

SELECT COUNT(*) FROM v_name_graph;
SELECT COUNT(*) FROM StationConnection;
```

Both counts should be the same and greater than zero. If both are 0, check that the train import completed successfully, then rerun `train_view.sql`.

#### When the train data changes

`StationConnection` is a stored copy, so it is not updated automatically. If station data changes (stations added, edited or deleted, or the train import is re-run with different data), re-run `train_view.sql` to refresh it. The file can be run any number of times.

Changes that do not affect station names, codes or lines (for example, renaming a line) do not require a refresh.

The fewest-stops route query reads from `StationConnection`. The fewest-transfers query uses the train views.

### 4.6 Verify the MySQL import

After running both import scripts and `train_view.sql`, execute these queries in MySQL Workbench or DBeaver:

```sql
USE Transitiq;

-- Bus tables
SELECT COUNT(*) AS total_bus_stops FROM BusStop;
SELECT COUNT(*) AS total_bus_services FROM BusService;
SELECT COUNT(*) AS total_bus_routes FROM BusRoute;

-- Train tables
SELECT COUNT(*) AS total_train_lines FROM TrainLine;
SELECT COUNT(*) AS total_train_stations FROM TrainStation;
SELECT COUNT(*) AS total_station_lines FROM StationLine;

-- Train route table
SELECT COUNT(*) AS total_station_connections FROM StationConnection;
```

- The bus table counts should reflect the successfully imported records from the saved JSON files. Counts may differ from the JSON source totals due to skipped records or duplicate primary keys.
- `StationConnection` should have the same number of rows as `v_name_graph`.
- Re-running `bus_import.py` reloads the saved JSON files into MySQL.

---

## 5. Set up MongoDB

MongoDB stores the time-based operational data: station crowd density, train service alerts and bus arrival snapshots.

### 5.1 Install MongoDB

Install MongoDB Community Server for your operating system, then start it.

- **macOS:** Follow the [Homebrew installation guide](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-os-x/). For MongoDB 8.0, run `brew services start mongodb-community@8.0`.
- **Linux:** Follow the [MongoDB guide for your Linux distribution](https://www.mongodb.com/docs/manual/administration/install-on-linux/). On systemd installations using the official packages, run `sudo systemctl start mongod`. [Ubuntu setup example](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-ubuntu/)
- **Windows:** Follow the [MongoDB Windows installation guide](https://www.mongodb.com/docs/v8.0/tutorial/install-mongodb-on-windows/) and start the MongoDB service from Services if it is stopped.

Connect using `mongosh` or the optional MongoDB Compass. The default connection URI is `mongodb://localhost:27017/`. The sample importers create the collections and indexes.

### 5.2 Check your settings

The sample importers and Flask read `MONGO_URI` and `MONGO_DB` from `backend/.env` (section 3.1). If your local database already contains other data, you can set `MONGO_DB` to a fresh name such as `TransitIQ_demo` for the sample demo.

### 5.3 Load the train crowd and service alert samples

Run the one-time importer from the project root.

```powershell
python database/scripts/train_sample_import.py
```

The importer reads two bundled files from `datasets/mongodb/sample_data/` and prints the following counts.

| Sample file | MongoDB collection | Sample documents |
|---|---|---:|
| `StationCrowdDensity.json` | `StationCrowdDensity` | 86,466 |
| `TrainServiceAlert.json` | `TrainServiceAlert` | 5 |

The importer creates the collections and their indexes through `mongo_db.py`. Rerunning it replaces matching sample documents by `_id`. The train crowd and alert features use these saved snapshots.

### 5.4 Check your data

In MongoDB Compass, open the database named by `MONGO_DB` and check the **Documents** and **Indexes** tabs for both collections. After starting Flask (section 6), open `http://localhost:5000/crowd-dashboard` to view crowd levels, busy-hour summaries and the latest saved service alert.

### 5.5 Load the bus arrival sample data

Bus arrival monitoring uses the sample data in `datasets/mongodb/sample_data/BusArrival.zip`. It holds 3,417 snapshots of every service at 10 bus stops, taken about every 15 minutes from 31 Oct to 8 Nov 2026 (with a few gaps).

From the project root, run:

```
python database/scripts/bus_arrival_sample_import.py
```

Expected output:

```
Read 3417 snapshots from BusArrival.zip
Saved 3417 snapshots for 10 stops
From 31 Oct 2026 20:53 to 08 Nov 2026 00:11 (SGT)
```

The script reads the zip directly, so there is no need to unzip it or import it through Compass. It creates the `BusArrival` collection and its index. Each run deletes the existing documents in `BusArrival` before loading the bundled samples. Back up any documents you want to keep.

The 10 monitored stops are:

| Stop code | Name | Stop code | Name |
|---|---|---|---|
| 46009 | Woodlands Int | 22009 | Boon Lay Int |
| 54009 | Ang Mo Kio Int | 14009 | HarbourFront Int |
| 67009 | Sengkang Int | 08057 | Dhoby Ghaut Stn |
| 75009 | Tampines Int | 09047 | Orchard Stn/Tang Plaza |
| 52009 | Toa Payoh Int | 17171 | Clementi Stn |

#### Bus arrival endpoints

Start the app (section 6), then try these. The Bus arrivals box on the test page uses `/latest`.

| Method | Path | Description |
|---|---|---|
| GET | `/api/bus-arrivals/stops` | Monitored stops with snapshot counts and date range |
| GET | `/api/bus-arrivals/75009/latest` | Latest snapshot for a stop |
| GET | `/api/bus-arrivals/75009/history?service=10&hours=24` | Past snapshots for one service at a stop |
| GET | `/api/bus-arrivals/75009/average-wait?hours=24` | Average, shortest and longest wait per service (aggregation pipeline) |
| GET | `/api/bus-arrivals/75009/crowding?hours=24` | Share of buses with seats, standing room or limited standing (aggregation pipeline) |
| PUT | `/api/bus-arrivals/75009/name` | Rename a stop in all its snapshots. Body: `{"bus_stop_name": "Tampines Bus Interchange"}` |
| DELETE | `/api/bus-arrivals/old?days=7` | Delete snapshots older than the given number of days |

Notes:

- `hours` is between 1 and 168 (default 24). The window counts back from the stop's newest snapshot, not from the current time, so the analytics also work on the saved data.
- On the test page, each snapshot shows the arrival times as they were recorded, with the date and time it was taken.
- **Warning:** `DELETE /api/bus-arrivals/old?days=7` uses the current time, so it deletes all bundled snapshots once they are older than seven days. If that happens, run `bus_arrival_sample_import.py` again.

---

## 6. Run the app

From the project root, run the app using the same Python command you used
to install the dependencies:

```bash
python backend/app.py
```

If you used `python3` or `py` during setup, use that command in place of `python`.

- Open [TransitIQ](http://127.0.0.1:5000/) for the network overview, train and bus search, CRUD forms, route planner and saved bus arrivals.
- Open [Station Crowd](http://127.0.0.1:5000/crowd-dashboard) for the latest saved train alerts, crowd readings and busy-hour analysis.

Leave the terminal open while using the app. Press `Ctrl+C` to stop it. If port 5000 is occupied, run `python -m flask --app backend/app.py run --port 5001` from the project root and use port 5001 in your browser. (Use `python3` or `py` here too if that’s what you used during setup)

### Example API requests

| Feature | GET path |
|---|---|
| Bus stop search | `/api/bus/stops?q=Orchard` |
| Bus route | `/api/bus/services/27/route?direction=1` |
| Direct bus connections | `/api/bus/analysis/direct-connections?origin_code=64009&destination_code=64397` |
| Stop connectivity | `/api/bus/analysis/stop-connectivity` |
| Operator comparison | `/api/bus/analysis/operator-comparison` |
| Train station search | `/api/train/stations?q=Bishan&line=NSL` |
| Fewest train transfers | `/api/train/analytics/route?from=NS1&to=NE17` |
| Fewest train stops | `/api/train/analytics/shortest-route?from=NS1&to=NE17` |
| Saved station crowd readings | `/api/crowd/latest?line_code=NSL` |
| Station busy hours | `/api/crowd/busy-hours?station_code=DT4` |
| Latest saved train service alert | `/api/crowd/alerts/latest` |

### Demo checks

- **MySQL search.** Open the Bus tab and search for `Orchard` under **Search bus stops**. The response should contain stop records. Under **Direct connections**, try origin `64009` and destination `64397`.
- **MySQL CRUD.** In **Manage bus records → Bus Stop**, use an unused demo code such as `DEMO01`. Create it with road name `Demo Road`, description `Demo Stop`, latitude `1.300757` and longitude `103.856110`. Read it back, update the description, read it again to verify the change, then delete the demo record. Keep the same stop code throughout.
- **MongoDB crowd analysis.** Open **Station Crowd → Station Busy Hours**, search for `DT4`, and point out the observation counts and time range beside the crowd percentages.
- **MongoDB bus arrivals.** In the Bus tab, look up `75009` under **Bus arrivals**. Use the snapshot timestamp to explain when the predictions were recorded.

## 7. Troubleshooting

### Setup and imports

| Problem | Fix |
|---|---|
| `ModuleNotFoundError: mysql` | Run section 2 again, using the same Python that runs the script |
| `ModuleNotFoundError: No module named 'pymongo'` | Run section 2 |
| `Table ... doesn't exist` | Execute the database creation and schema scripts first (section 4.1) |
| `Table ... StationConnection doesn't exist` | Run `train_schema.sql` before `train_view.sql` |
| `View ... doesn't exist` | Run `train_view.sql` (section 4.5) |
| `Can't connect to MySQL server` | Start the MySQL service and check the `host` and `port` values |
| `Access denied` | Check the MySQL username, password and permissions |
| `FileNotFoundError` | Check bus JSON files in `datasets/mysql/bus/` and train CSV files in `datasets/mysql/train/csv/`. |
| Garbled Chinese text | Re-export the train CSVs as UTF-8 |
| Bus records skipped | Check the reported missing fields, invalid values or foreign-key references |
| Different database row counts | Review skipped records, duplicate keys and the saved dataset record counts. |
| Bus table clearing fails | Check whether other tables reference the bus tables through foreign keys |
| Route API returns no route, or `StationConnection` has 0 rows | Run the train import, then re-run `train_view.sql` |
| Route results look out of date after changing stations | Re-run `train_view.sql` to refresh `StationConnection` |
| MongoDB scripts cannot connect | Make sure the MongoDB service is running and `MONGO_URI` in `backend/.env` is correct |
| The train crowd dashboard shows no saved data | Check `MONGO_DB` in `backend/.env` and run `train_sample_import.py` (section 5.3) |
| Bus arrival endpoints return no data, or `/latest` returns 404 | Run `bus_arrival_sample_import.py` (section 5.5) and use one of the 10 monitored stop codes |
| Bus arrival `history` returns no rows | Check that the service stops at that stop (see `/latest` for the services there) |

### Running the API

| Problem | Fix |
|---|---|
| `Import "flask" could not be resolved` (VS Code) | Run section 2, then pick the right interpreter with `Ctrl+Shift+P`, then Python: Select Interpreter |
| `ModuleNotFoundError` when starting the server | Run `python -m pip install -r requirements.txt` so pip uses the same Python |
| `Authentication plugin 'auth_gssapi_client' is not supported` | Another server (usually MariaDB) is answering on your port, or the password is wrong. Check `.env` and set `DB_PORT` to the MySQL 8.0 port from `SELECT @@port` |
| `Can't connect to MySQL server` when starting the API | Start the MySQL service and check `DB_HOST` and `DB_PORT` in `.env` |
| The glance cards show `n/a` | Check every value in `.env` and that `DB_NAME` is `Transitiq` |
| Test page at `/` is blank | Check that `frontend/templates/transit_iq.html` exists |
| Port 5000 already in use or the browser returns 403 | Start Flask on port 5001 using the command in section 6 |

### How to use the website

The home page shows station and bus stop counts, train service status, the number of stations on each line, and the breakdown of bus services by operator. 

Use the **Train** and **Bus** tabs to switch between tools.

#### Train tab

| Feature | How to use it |
|---|---|
| Search stations | Enter a station name such as `Bishan`. Leave **Line code** blank to search all lines, or enter `NSL` to narrow the results. |
| Find a station | Enter a station code such as `NS17` and click **Get station**. |
| Station neighbours | Enter a station code and click **Get neighbours** to see directly connected stations. |
| Route planner | Enter `NS1` and `NE17` as the From and To codes. Choose **Fewest transfers** or **Fewest stops**. |
| Network analytics | Select **Line sizes**, **Interchanges**, or **Line connections** to explore the train network. |
| Manage station records | Create, update, or delete a station. A new station needs a unique station code, English and Chinese names, and an existing line code. Use **Find a station** to read it back. |

#### Bus tab

| Feature | How to use it |
|---|---|
| Bus arrivals | Enter a monitored stop code such as `75009` and click **Get arrivals**. Check the timestamp to see when the predictions were recorded. |
| Search bus stops | Search by stop code, road name, or stop name. Try `Orchard`. |
| Bus Services | Click **Get bus services** to list the services and their directions. |
| Find a bus route | Enter service `27`, choose direction `1`, and click **Get bus route** to see its stops in order. |
| Direct connections | Enter origin `64009` and destination `64397` to find services that visit both stops in that order. |
| Bus network analysis | Select **Stop connectivity** to see stops served by at least five distinct services, or **Operator comparison** to compare service counts and route distances. |

**Manage bus records** has Create, Read, Update, and Delete controls for **Bus Stop**, **Bus Service**, and **Bus Route**. Use the primary key shown on each form to identify the record. When creating related test records, create the stops first, then the service, then the route entries. Delete them in reverse order.

#### Station Crowd

- **Train service status:** View the latest saved service alert and any advisories.
- **Station Crowd Levels:** Filter the latest saved readings by train line, station code, or crowd level. Use **Clear filters** to reset.
- **Station Busy Hours:** Search by station name or code, such as `DT4`, to view hourly crowd patterns from the recorded observations.

#### Reading the results

On the main page, the **API response** panel shows the HTTP status and response time. Results appear in a table where applicable. Expand **Raw response** to inspect the JSON.

### Bus CRUD troubleshooting

| Problem | Fix |
|---|---|
| Update returns `404` or `Record not found` | Use the existing record’s primary key. For services, check the direction. For routes, check the direction and stop sequence. Use Read to confirm the record exists. |
| Update returns `400` | Enter at least one editable field and check the validation message for the required format. |
| Create returns a duplicate-key error | Choose a new primary key, or use Update to edit the existing record. |
| Create or Update returns a foreign-key error | Create the referenced stops first, then the bus service and direction, then the route entries. |
| Delete is blocked by a foreign key | Remove or update dependent records before deleting the stop or service they reference. |
| View created records is empty even though rows exist | This list tracks records created through the tester in the current browser and at the current hostname and port. Use the regular list endpoints to see other records. |
| Test records disappear after running the bus importer | The importer clears and reloads all three bus tables. Create your test records after importing. |
| A successful write is followed by a read error | The write may already have been saved. Read the record before retrying Create. |

## 8. LTA data

TransitIQ uses public transport data from LTA DataMall for this academic project. The bundled datasets include bus stops, services and routes, train stations and lines, saved bus arrival predictions, bus load and vehicle type, station crowd readings, and train service alerts. Arrival predictions reflect what LTA reported when each snapshot was collected.
