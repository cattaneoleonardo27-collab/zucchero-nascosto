# Bevi per HUAWEI WATCH FIT 3

App Lite Wearable (progetto FA, JS + HML + CSS): contatore bicchieri sulla giornata,
obiettivo ciclabile (6 → 8 → 10 → 12 con un tocco), vibrazione di conferma,
memoria locale con azzeramento automatico a mezzanotte.

## Cosa serve la prima volta

1. Account sviluppatore Huawei (gratuito, nessuna quota annuale):
   - registrazione HUAWEI ID: https://developer.huawei.com/consumer/en/doc/start/registration-and-verification-0000001053628148
   - verifica identità individuale: https://developer.huawei.com/consumer/en/doc/start/ibca-0000001062388135
   - console: https://developer.huawei.com/consumer/en/console
2. DevEco Studio (Windows 10/11 64 bit): https://developer.huawei.com/consumer/en/download/
3. Un telefono **Huawei** con HarmonyOS (non NEXT) con Huawei Health e DevEco Assistant:
   è l'unico modo documentato per installare un HAP su un Lite Wearable.

## Compilare

1. DevEco Studio → New Project → **[Lite] Empty Ability**, device type **Lite Wearable**,
   bundle name `it.nicolodi.bevi`.
2. Copia nelle cartelle del progetto nuovo:
   - `entry/src/main/config.json`
   - `entry/src/main/js/default/` (app.js e pages/index)
   - `entry/src/main/resources/base/element/string.json`
   - `entry/src/main/resources/base/media/icon.png`
3. File → Project Structure → Signing Configs → *Automatically generate signature*
   (per i Lite Wearable non funziona: la firma va fatta a mano, vedi doc Huawei
   "Signing Your App/Atomic Service").
4. Build → Build HAP(s)/APP(s) → Build HAP(s).

## Installare

- **Percorso documentato**: telefono Huawei → Huawei Health + DevEco Assistant →
  "Wrist-connect watch assistant" → installa il HAP firmato.
- **Percorso sperimentale senza telefono Huawei**: https://github.com/G4bri3lYang/watch-bridge
  (Windows, BLE diretto, testato su FIT 3; installa solo HAP già firmati).

## Note

- Un Lite Wearable non ha timer in background: l'app conta e ricorda il progresso,
  i promemoria a intervalli li manda l'app Android `bevi/` (le sue notifiche
  compaiono sul Fit 3 tramite Huawei Health).
- Il codice non è stato compilato né provato su un dispositivo: qui non c'è l'SDK Huawei.
