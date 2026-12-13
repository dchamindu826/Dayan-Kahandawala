# Moving to the real VPS and domain

The free server and the real one are set up by the same script, so moving is short.
Plan about 30 minutes, ideally when the studio is closed.

## 1. Before the day
- Buy the VPS (Ubuntu 22.04 or 24.04) and point **4 DNS A records** at its IP:
  `dayankahandawaladance.com`, `pos.`, `class.`, `admin.` (leave the free server running).
- Wait until all 4 names show the new IP (`nslookup pos.dayankahandawaladance.com`).

## 2. Set up the new server (data not moved yet)
```bash
sudo DOMAIN=dayankahandawaladance.com EMAIL=you@gmail.com bash setup.sh
```
When it asks for the first admin, press Ctrl+C (the users come with the data).

## 3. Move the data
On the **free server** — stop the app so nothing changes, then take a final backup:
```bash
sudo systemctl stop dayan-app
sudo -u dayan env BACKUP_DIR=/var/backups/dayan /opt/dayan/ops/backup.sh
scp /var/backups/dayan/daily/$(ls -t /var/backups/dayan/daily | head -1) ubuntu@NEW_SERVER_IP:/tmp/
```
On the **new server**:
```bash
sudo systemctl stop dayan-app
cd /opt/dayan && sudo -u dayan ops/restore.sh /tmp/dayan_*.dump   # type RESTORE
sudo systemctl start dayan-app
```

## 4. Counters and desks
- Open the new addresses once on each counter/desk and sign in again (sign-ins don't move
  between domains). Install the POS / Class apps again from the new address.
- **Before switching**, make sure each counter shows "Up to date" on the old address — changes
  saved offline on a device are kept for that address only.
- Re-print nothing: QR labels, class cards and bills keep working (codes don't depend on the domain).

## 5. After
- Check `https://dayankahandawaladance.com/api/health?token=…` (token is in `/opt/dayan/.env`).
- Set up the off-site backup copy (README → Backups).
- Keep the free server for a week, then delete it.
