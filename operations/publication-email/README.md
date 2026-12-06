# Foundation publication email

The Foundation website handles subscription requests. The web app verifies the mailbox, updates the direct membership of `updates@agileai.foundation`, and sends a Foundation receipt. Google Groups remains the delivery list. Previously issued Google Groups links still work and may generate Google's own notices.

## Workspace setup

1. Use a Workspace account that can manage members of the publication group and has `updates@agileai.foundation` as its primary or verified Gmail **Send mail as** address. A group address by itself does not provide sending rights.
2. In a standalone Apps Script project owned by that account, install `Code.gs`, `Mail.gs`, and `appsscript.json`. The manifest enables Gmail and Admin Directory. If the script uses a separately managed Google Cloud project, enable Gmail API and Admin SDK API there as well.
3. Run `foundationPublicationSetup_` in the script editor. Authorize the displayed permissions. Setup verifies the sender and group and installs daily cleanup of expired mailbox proofs. The web app executes as this account and accepts anonymous form submissions.
4. Deploy a **Web app** version. Select **Execute as me** and access **Anyone** so outside readers can submit a request. Put its production `/exec` URL into `docs/updates/email/config.json` as `endpoint` and publish with `acceptRequests` set to `false`.

## Verify and activate

Open `https://agileai.foundation/updates/email/?preview=managed`. Subscribe using the consenting test mailbox. Open the branded message and press the confirmation button. Check both the receipt and the direct group membership.

For a private announcement test, set the script property `FOUNDATION_TEST_RECIPIENT` to the same mailbox and run `testFoundationPublication_` in the editor. It sends one test message to that direct subscriber. Use its unsubscribe link, confirm in the inbox, then verify the branded receipt and removal from the group. Running the private test again should stop before sending. Check for additional provider-generated notices in the inbox.

After the full test passes, publish `acceptRequests: true` with the tested endpoint. Switch it back to `false` to restore the standard Google Groups signup links. Keep the working endpoint configured so outstanding Foundation links can finish their confirmation.

## Announce a publication

Publish the item to the Foundation Atom feed first. Set the script property `FOUNDATION_PUBLICATION_ID` to the full ID of the newest feed entry. Run `publishSelectedFoundationEntry_` from the editor to deliver its title, summary, and link to the announcement group.

The publisher records a send attempt before contacting Gmail. If a send is interrupted, check the sender's Sent folder and the group conversation before clearing that entry's sending record. Posting a feed entry, deploying a version, and opening a confirmation link do not themselves send an announcement.

## Local checks

From the repository root, run `node --test tests/publication-email.test.cjs operations/publication-email/mail.test.cjs`.
