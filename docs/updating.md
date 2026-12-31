# Updating a copy that already has your data

For a copy that runs without Docker, on Windows, Mac or Linux. Your data stays where it is, and the sample is never loaded.

[What changed](../CHANGELOG.md) says what each version brings and whether it changes the database.

## 1. Stop Atlas

Press Ctrl+C in the window where it runs. On Windows the update fails while Atlas is still running, because its files are in use.

## 2. Back up the database

The user, database name and port are in `DATABASE_URL` in your `.env` file: `postgresql://USER:PASSWORD@localhost:PORT/DATABASE`. It asks for the password.

Windows (PowerShell; change 17 to your version of PostgreSQL):

```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -h localhost -p 5432 -U atlas -Fc -f "$HOME\atlas-backup.dump" atlas
```

Mac or Linux:

```bash
pg_dump -h localhost -p 5432 -U atlas -Fc -f ~/atlas-backup.dump atlas
```

Keep the file outside this folder. It holds your real data.

## 3. Get the new version and start it

```bash
git pull
npm run sync
npm start
```

`npm run sync` installs packages, makes the database changes, adds any missing reference technologies and builds the app. It runs only the changes your database doesn't have yet, so running it twice does no harm. Lines that start with `npm warn` can be ignored.

## 4. Check

```bash
npx prisma migrate status
```

It should say **Database schema is up to date**. Then open Atlas: the number of applications and people on Pulse should be what it was.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `git pull` says your changes would be overwritten | `git status` lists the files. If you didn't mean to change them, `git restore FILE`, then pull again |
| `EPERM` or `EBUSY` during `npm run sync` | Atlas or another program still has the files open. Stop it and run `npm run sync` again |
| `Can't reach database server` | PostgreSQL isn't running, or `DATABASE_URL` in `.env` is wrong |
| `permission denied` or `must be owner` | The database user may not change tables. Use the user that created them |

If `npm run sync` stops part way, fix the cause and run it again. It carries on from where it was.

## Going back

Put the backup into a new, empty database and point Atlas at it. The current database is left as it is, so nothing is lost if you change your mind. Anything entered since the backup is only in the current one.

1. Stop Atlas.
2. Make the database and fill it. The first command asks for the password of the `postgres` user, the second for Atlas's own.

   Windows (PowerShell):

   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -h localhost -p 5432 -U postgres -O atlas atlas_before
   & "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" -h localhost -p 5432 -U atlas --no-owner -d atlas_before "$HOME\atlas-backup.dump"
   ```

   Mac or Linux:

   ```bash
   createdb -h localhost -p 5432 -U postgres -O atlas atlas_before
   pg_restore -h localhost -p 5432 -U atlas --no-owner -d atlas_before ~/atlas-backup.dump
   ```

3. In `.env`, change the database name at the end of `DATABASE_URL` to `atlas_before`.
4. Go to the earlier version and start it. `3f7687f` is the one before 0.2.0; `git log --oneline` lists the others.

   ```bash
   git switch --detach 3f7687f
   npm run sync
   npm start
   ```

To come forward again: `git switch main`, put the old name back in `.env`, then `npm run sync` and `npm start`.
