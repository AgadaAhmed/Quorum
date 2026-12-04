/**
 * Firestore rules tests for Quorum.
 * Run via:  npm run test:rules
 * (which is: firebase emulators:exec --only firestore "node rules-test/test.js")
 */
const fs = require('fs');
const path = require('path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, getDoc, getDocs, deleteDoc, collection, addDoc, query, where, serverTimestamp } = require('firebase/firestore');

const RULES = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');

let passed = 0;
let failed = 0;
async function check(name, promise) {
  try {
    await promise;
    console.log('  PASS  ' + name);
    passed++;
  } catch (e) {
    console.log('  FAIL  ' + name + '  -> ' + (e && e.message ? e.message : e));
    failed++;
  }
}

(async () => {
  const testEnv = await initializeTestEnvironment({
    projectId: 'quorum-rules-test',
    firestore: { rules: RULES },
  });

  const alice = testEnv.authenticatedContext('alice').firestore(); // creator
  const bob = testEnv.authenticatedContext('bob').firestore();     // participant
  const carol = testEnv.authenticatedContext('carol').firestore(); // outsider
  const dave = testEnv.authenticatedContext('dave').firestore();
  const prouser = testEnv.authenticatedContext('prouser').firestore();

  // Reset all docs to a known state (admin context bypasses rules).
  async function seed() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/alice'), {
        displayName: 'Alice', subscriptionTier: 'free', friends: [], friendRequests: [], blockedUsers: [],
      });
      await setDoc(doc(db, 'users/bob'), { displayName: 'Bob', subscriptionTier: 'free', friends: [] });
      await setDoc(doc(db, 'users/prouser'), {
        displayName: 'Pro', subscriptionTier: 'pro', friends: [], friendRequests: [], blockedUsers: [],
      });
      // Public plan, alice creator, votes seeded with alice.
      await setDoc(doc(db, 'plans/pub1'), {
        createdBy: 'alice', isPublic: true, participants: ['alice'], votes: ['alice'],
        requiredVotes: 3, status: 'pending', title: 'Public Plan',
      });
      // Private plan with alice + bob.
      await setDoc(doc(db, 'plans/priv1'), {
        createdBy: 'alice', isPublic: false, participants: ['alice', 'bob'], votes: ['alice'],
        requiredVotes: 2, status: 'pending', title: 'Private Plan',
      });
      // Private plan with only alice (carol is an outsider).
      await setDoc(doc(db, 'plans/priv2'), {
        createdBy: 'alice', isPublic: false, participants: ['alice'], votes: [],
        requiredVotes: 2, status: 'pending', title: 'Private Solo',
      });
      // Public plan that has already reached quorum (3/3).
      await setDoc(doc(db, 'plans/quorum'), {
        createdBy: 'alice', isPublic: true, participants: ['alice'], votes: ['alice', 'bob', 'carol'],
        requiredVotes: 3, status: 'pending', title: 'At Quorum',
      });
      // Public plan short of quorum (1/3).
      await setDoc(doc(db, 'plans/noquorum'), {
        createdBy: 'alice', isPublic: true, participants: ['alice'], votes: ['alice'],
        requiredVotes: 3, status: 'pending', title: 'No Quorum',
      });
      // Private plan with an admin (bob) plus the creator (alice) and a member (carol).
      await setDoc(doc(db, 'plans/adminplan'), {
        createdBy: 'alice', isPublic: false,
        participants: ['alice', 'bob', 'carol'], admins: ['bob'], votes: ['alice'],
        requiredVotes: 3, status: 'pending', title: 'Admin Plan',
      });
    });
  }

  // ───────────────────────── Subscription lockdown ─────────────────────────
  console.log('\nSubscription-lockdown rules:');
  await seed();
  await check('owner can edit own displayName',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { displayName: 'Alice A.' })));
  await check('owner CANNOT set subscriptionTier=pro',
    assertFails(updateDoc(doc(alice, 'users/alice'), { subscriptionTier: 'pro' })));
  await check('owner CANNOT smuggle tier alongside a profile edit',
    assertFails(updateDoc(doc(alice, 'users/alice'), { displayName: 'X', subscriptionTier: 'pro' })));
  await check('other user can add a friend request',
    assertSucceeds(updateDoc(doc(bob, 'users/alice'), { friendRequests: [{ fromId: 'bob' }] })));
  await check('other user CANNOT set my subscriptionTier',
    assertFails(updateDoc(doc(bob, 'users/alice'), { subscriptionTier: 'pro' })));
  await check('cannot create own doc already pro',
    assertFails(setDoc(doc(carol, 'users/carol'), { displayName: 'Carol', subscriptionTier: 'pro' })));
  await check('can create own doc as free',
    assertSucceeds(setDoc(doc(dave, 'users/dave'), { displayName: 'Dave', subscriptionTier: 'free' })));

  console.log('\nUsername rules:');
  await seed();
  await check('owner CAN set a normal username',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { username: 'alice_99', usernameLower: 'alice_99' })));
  await check('owner CANNOT set an all-number username',
    assertFails(updateDoc(doc(alice, 'users/alice'), { username: '12345', usernameLower: '12345' })));
  await check('owner CANNOT set a username starting with a number',
    assertFails(updateDoc(doc(alice, 'users/alice'), { username: '9lives' })));
  await check('owner CANNOT set a 2-char username',
    assertFails(updateDoc(doc(alice, 'users/alice'), { username: 'ab' })));
  await check('cannot create own doc with an all-number username',
    assertFails(setDoc(doc(carol, 'users/carol'), { displayName: 'Carol', username: '000000' })));
  await check('can create own doc with a valid username',
    assertSucceeds(setDoc(doc(carol, 'users/carol'), { displayName: 'Carol', username: 'carol' })));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users/legacy'), { displayName: 'Old', username: '123456' });
  });
  await check('existing all-number username still lets the owner edit other fields',
    assertSucceeds(updateDoc(doc(testEnv.authenticatedContext('legacy').firestore(), 'users/legacy'), { displayName: 'Old timer' })));

  // ───────────────────────── Pro customization lockdown ─────────────────────────
  console.log('\nPro customization lockdown:');
  await seed();
  await check('free owner CAN set nameColor (everything free)',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { nameColor: 'crimson' })));
  await check('free owner CAN set avatarGifUrl (everything free)',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { avatarGifUrl: 'https://t/x.gif' })));
  await check('free owner CAN set tagline (everything free)',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { tagline: 'hi' })));
  await check('free owner CAN still edit bio (free field)',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { bio: 'hello' })));
  await check('free owner CAN still edit displayName',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { displayName: 'Alice A.' })));
  await check('pro owner CAN set nameColor + accent + tagline',
    assertSucceeds(updateDoc(doc(prouser, 'users/prouser'),
      { nameColor: 'crimson', profileAccent: 'teal', tagline: 'here for it' })));
  await check('pro owner CAN set avatar/banner gif fields',
    assertSucceeds(updateDoc(doc(prouser, 'users/prouser'),
      { avatarGifUrl: 'https://t/a.gif', avatarStillUrl: 'https://t/a.png',
        bannerGifUrl: 'https://t/b.gif', bannerStillUrl: 'https://t/b.png' })));
  await check('nobody can self-assign subscriptionTier',
    assertFails(updateDoc(doc(alice, 'users/alice'), { subscriptionTier: 'pro' })));

  // ───────────────────────── Plans: read ─────────────────────────
  console.log('\nPlans — read:');
  await seed();
  await check('outsider can read a PUBLIC plan',
    assertSucceeds(getDoc(doc(carol, 'plans/pub1'))));
  await check('outsider CANNOT read a PRIVATE plan',
    assertFails(getDoc(doc(carol, 'plans/priv2'))));
  await check('participant can read their private plan',
    assertSucceeds(getDoc(doc(bob, 'plans/priv1'))));

  // ───────────────────────── Plans: create ─────────────────────────
  console.log('\nPlans — create:');
  await seed();
  await check('user can create a plan as themselves',
    assertSucceeds(setDoc(doc(dave, 'plans/new1'), { createdBy: 'dave', isPublic: true, participants: ['dave'], votes: ['dave'], requiredVotes: 3, status: 'pending' })));
  await check('CANNOT create a plan spoofing another creator',
    assertFails(setDoc(doc(dave, 'plans/new2'), { createdBy: 'alice', isPublic: true, participants: ['dave'], votes: [], requiredVotes: 3, status: 'pending' })));
  await check('CANNOT create a plan without seeding self as participant',
    assertFails(setDoc(doc(dave, 'plans/new3'), { createdBy: 'dave', isPublic: true, participants: [], votes: [], requiredVotes: 3, status: 'pending' })));

  // ───────────────────────── Plans: vote ─────────────────────────
  console.log('\nPlans — vote:');
  await seed();
  await check('outsider can vote on a PUBLIC plan (adds self)',
    assertSucceeds(updateDoc(doc(carol, 'plans/pub1'), { votes: ['alice', 'carol'] })));
  await seed();
  await check('outsider CANNOT vote on a PRIVATE plan',
    assertFails(updateDoc(doc(carol, 'plans/priv2'), { votes: ['carol'] })));
  await seed();
  await check('CANNOT stuff the ballot with another uid',
    assertFails(updateDoc(doc(carol, 'plans/pub1'), { votes: ['alice', 'bob'] })));
  await seed();
  await check('participant can vote on their private plan',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { votes: ['alice', 'bob'] })));

  // ───────────────────────── Plans: confirm at quorum ─────────────────────────
  console.log('\nPlans — confirm:');
  await seed();
  await check('can confirm when quorum reached',
    assertSucceeds(updateDoc(doc(carol, 'plans/quorum'), { status: 'confirmed' })));
  await seed();
  await check('CANNOT confirm when quorum NOT reached',
    assertFails(updateDoc(doc(carol, 'plans/noquorum'), { status: 'confirmed' })));

  // ───────────────────────── Plans: join ─────────────────────────
  console.log('\nPlans — join:');
  await seed();
  await check('outsider can self-join a PUBLIC plan',
    assertSucceeds(updateDoc(doc(carol, 'plans/pub1'), { participants: ['alice', 'carol'] })));
  await seed();
  await check('outsider CANNOT self-join a PRIVATE plan (the leak)',
    assertFails(updateDoc(doc(carol, 'plans/priv2'), { participants: ['alice', 'carol'] })));
  await seed();
  await check('CANNOT join while also adding someone else',
    assertFails(updateDoc(doc(carol, 'plans/pub1'), { participants: ['alice', 'carol', 'dave'] })));
  await seed();
  await check('CANNOT "join" while removing an existing participant',
    assertFails(updateDoc(doc(carol, 'plans/pub1'), { participants: ['carol'] })));

  // ───────────────────────── Plans: leave ─────────────────────────
  console.log('\nPlans — leave:');
  await seed();
  await check('participant can leave (removes self)',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { participants: ['alice'], votes: ['alice'] })));
  await seed();
  await check('outsider CANNOT "leave" a plan they are not in',
    assertFails(updateDoc(doc(carol, 'plans/priv1'), { participants: ['alice'], votes: ['alice'] })));
  await seed();
  await check('CANNOT remove someone OTHER than yourself',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), { participants: ['bob'], votes: [] })));

  // ───────────────────────── Plans: collaborative content ─────────────────────────
  console.log('\nPlans — collaborative content:');
  await seed();
  await check('participant can add a comment',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { 'comments.c1': { text: 'hi', authorId: 'bob' } })));
  await seed();
  await check('participant can add a photo + react',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { 'reactions.fire': ['bob'] })));
  await seed();
  await check('outsider CANNOT add a comment to a private plan',
    assertFails(updateDoc(doc(carol, 'plans/priv2'), { 'comments.c1': { text: 'x', authorId: 'carol' } })));
  await seed();
  await check('participant CANNOT change the title (creator-only field)',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), { title: 'Hijacked' })));
  await seed();
  await check('participant CANNOT flip isPublic',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), { isPublic: true })));

  // ───────────────────────── Plans: delete ─────────────────────────
  console.log('\nPlans — delete:');
  await seed();
  await check('non-creator CANNOT delete a plan',
    assertFails(deleteDoc(doc(bob, 'plans/priv1'))));
  await seed();
  await check('creator CAN delete their plan',
    assertSucceeds(deleteDoc(doc(alice, 'plans/priv1'))));

  // ───────────────────────── Plans: moments subcollection ─────────────────────────
  console.log('\nPlans — moments subcollection:');
  await seed();
  await check('participant can add a moment',
    assertSucceeds(addDoc(collection(bob, 'plans/priv1/moments'), { url: 'x', uploadedBy: 'bob' })));
  await seed();
  await check('outsider CANNOT add a moment to a private plan',
    assertFails(addDoc(collection(carol, 'plans/priv2/moments'), { url: 'x', uploadedBy: 'carol' })));
  await seed();
  await check('participant can add a photo picked in a batch',
    assertSucceeds(addDoc(collection(bob, 'plans/priv1/moments'), { url: 'x', uploadedBy: 'bob', batchId: 'b1', batchSize: 3, batchIndex: 2 })));
  await seed();
  await check('participant CANNOT add a photo as someone else',
    assertFails(addDoc(collection(bob, 'plans/priv1/moments'), { url: 'x', uploadedBy: 'alice' })));
  await seed();
  await check('participant CANNOT add extra fields to a photo',
    assertFails(addDoc(collection(bob, 'plans/priv1/moments'), { url: 'x', uploadedBy: 'bob', caption: 'hi' })));
  await seed();
  await check('batch sizes stay small',
    assertFails(addDoc(collection(bob, 'plans/priv1/moments'), { url: 'x', uploadedBy: 'bob', batchSize: 50, batchIndex: 0 })));
  await seed();
  await check('batch index stays inside the batch',
    assertFails(addDoc(collection(bob, 'plans/priv1/moments'), { url: 'x', uploadedBy: 'bob', batchSize: 2, batchIndex: 2 })));
  async function seedMoment() {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'plans/priv1/moments/m1'), { url: 'x', uploadedBy: 'bob' });
    });
  }
  await seed(); await seedMoment();
  await check('nobody edits a photo',
    assertFails(updateDoc(doc(bob, 'plans/priv1/moments/m1'), { url: 'y' })));
  await seed(); await seedMoment();
  await check('whoever added a photo can take it down',
    assertSucceeds(deleteDoc(doc(bob, 'plans/priv1/moments/m1'))));
  await seed(); await seedMoment();
  await check('the host can take a photo down',
    assertSucceeds(deleteDoc(doc(alice, 'plans/priv1/moments/m1'))));
  await seed(); await seedMoment();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'plans/priv1'), { participants: ['alice', 'bob', 'dave'] });
  });
  await check('another participant CANNOT take someone else\'s photo down',
    assertFails(deleteDoc(doc(dave, 'plans/priv1/moments/m1'))));

  // ───────────────────────── Pick a place together (Phase 4) ─────────────────────────
  console.log('\nPick a place together:');
  await seed();
  await check('people in the plan swipe on their own record',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/members/bob'), { swipes: { p1: true, p2: false }, updatedAt: serverTimestamp() })));
  await seed();
  await check('at most 10 swipes',
    assertFails(setDoc(doc(bob, 'plans/priv1/members/bob'), {
      swipes: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`p${i}`, true])), updatedAt: serverTimestamp(),
    })));
  await seed();
  await check('nobody swipes for someone else',
    assertFails(setDoc(doc(bob, 'plans/priv1/members/alice'), { swipes: { p1: true }, updatedAt: serverTimestamp() })));
  await seed();
  await check('the host CANNOT write the shortlist directly (server only)',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { pickPlace: { options: [] } })));
  await seed();
  await check('nobody writes the match',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { pickPlaceMatch: { placeId: 'p1' } })));
  await check('a new plan CANNOT come with a shortlist',
    assertFails(setDoc(doc(alice, 'plans/newpick'), { createdBy: 'alice', participants: ['alice'], votes: ['alice'], requiredVotes: 2, status: 'pending', title: 'x', pickPlace: { options: [] } })));

  // ───────────────────────── Lift club (Phase 4) ─────────────────────────
  console.log('\nLift club:');
  await seed();
  await check('people in the plan offer seats on their own record',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/members/bob'), { ride: { seats: 3, from: 'Rosebank' }, updatedAt: serverTimestamp() })));
  await seed();
  await check('at most 7 seats',
    assertFails(setDoc(doc(bob, 'plans/priv1/members/bob'), { ride: { seats: 8 }, updatedAt: serverTimestamp() })));
  await seed();
  await check('no extra ride fields',
    assertFails(setDoc(doc(bob, 'plans/priv1/members/bob'), { ride: { seats: 2, plate: 'CA 123' }, updatedAt: serverTimestamp() })));
  await seed();
  await check('nobody claims a seat by writing it (server only)',
    assertFails(setDoc(doc(bob, 'plans/priv1/members/bob'), { rideWith: 'alice', updatedAt: serverTimestamp() })));
  await seed();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'plans/priv1/members/bob'), { rideWith: 'alice', rideWithAt: 1, updatedAt: 1 });
  });
  await check('a passenger can still update the rest of their record',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/members/bob'), { plusOnes: 1, updatedAt: serverTimestamp() }, { merge: true })));
  await check('…but not move their seat',
    assertFails(setDoc(doc(bob, 'plans/priv1/members/bob'), { rideWith: 'someone', updatedAt: serverTimestamp() }, { merge: true })));

  // ───────────────────────── Birthdays + surprise plans (Phase 4) ─────────────────────────
  console.log('\nBirthdays and surprise plans:');
  await check('you save your own birthday',
    assertSucceeds(setDoc(doc(bob, 'birthdays/bob'), { month: 10, day: 28, tellFriends: true, updatedAt: serverTimestamp() })));
  await check('nobody else reads it',
    assertFails(getDoc(doc(alice, 'birthdays/bob'))));
  await check('nobody writes someone else\'s',
    assertFails(setDoc(doc(alice, 'birthdays/bob'), { month: 1, day: 1 })));
  await check('real dates only',
    assertFails(setDoc(doc(bob, 'birthdays/bob'), { month: 13, day: 1 })));
  const surprise = (extra = {}) => ({ createdBy: 'alice', participants: ['alice', 'bob'], votes: ['alice'], requiredVotes: 2,
    status: 'pending', title: 'Carol\'s birthday', isPublic: false, surpriseFor: 'carol', ...extra });
  await check('a surprise plan for someone not in it',
    assertSucceeds(setDoc(doc(alice, 'plans/surp1'), surprise())));
  await check('…can\'t include them',
    assertFails(setDoc(doc(alice, 'plans/surp2'), surprise({ participants: ['alice', 'carol'] }))));
  await check('…can\'t be public',
    assertFails(setDoc(doc(alice, 'plans/surp3'), surprise({ isPublic: true }))));
  await check('…and can\'t be for yourself',
    assertFails(setDoc(doc(alice, 'plans/surp4'), surprise({ surpriseFor: 'alice' }))));
  await testEnv.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'plans/surp1'), surprise()); });
  await check('the host CANNOT add the birthday person later',
    assertFails(updateDoc(doc(alice, 'plans/surp1'), { participants: ['alice', 'bob', 'carol'] })));
  await check('…or change who it\'s for',
    assertFails(updateDoc(doc(alice, 'plans/surp1'), { surpriseFor: 'dave' })));
  await check('…but can still edit the details',
    assertSucceeds(updateDoc(doc(alice, 'plans/surp1'), { description: 'Shh' })));
  await check('the birthday person can\'t read it',
    assertFails(getDoc(doc(carol, 'plans/surp1'))));

  // ───────────────────────── Plans: admin roster ─────────────────────────
  console.log('\nPlans — admin roster:');
  await seed();
  await check('admin can add a participant',
    assertSucceeds(updateDoc(doc(bob, 'plans/adminplan'), { participants: ['alice', 'bob', 'carol', 'dave'] })));
  await seed();
  await check('admin can remove a member',
    assertSucceeds(updateDoc(doc(bob, 'plans/adminplan'), { participants: ['alice', 'bob'] })));
  await seed();
  await check('admin CANNOT remove the creator',
    assertFails(updateDoc(doc(bob, 'plans/adminplan'), { participants: ['bob', 'carol'] })));
  await seed();
  await check('non-admin member CANNOT remove another member',
    assertFails(updateDoc(doc(carol, 'plans/adminplan'), { participants: ['alice', 'carol'] })));
  await seed();
  await check('creator can promote a member to admin',
    assertSucceeds(updateDoc(doc(alice, 'plans/adminplan'), { admins: ['bob', 'carol'] })));
  await seed();
  await check('admin CANNOT smuggle a title change via the roster branch',
    assertFails(updateDoc(doc(bob, 'plans/adminplan'), { participants: ['alice', 'bob', 'carol', 'dave'], title: 'Hijacked' })));
  await seed();
  await check('outsider CANNOT add themselves to a private plan',
    assertFails(updateDoc(doc(dave, 'plans/adminplan'), { participants: ['alice', 'bob', 'carol', 'dave'] })));

  // ───────────────────────── Users: plan invites ─────────────────────────
  console.log('\nUsers — plan invites:');
  await seed();
  await check('someone can send a plan invite onto another user (planInvites)',
    assertSucceeds(updateDoc(doc(alice, 'users/bob'), { planInvites: [{ planId: 'pub1', planTitle: 'Public Plan', inviteCode: 'ABC', fromId: 'alice', fromName: 'Alice' }] })));
  await seed();
  await check('owner can clear their own plan invites',
    assertSucceeds(updateDoc(doc(bob, 'users/bob'), { planInvites: [] })));
  await seed();
  await check('CANNOT smuggle a tier change alongside a plan invite',
    assertFails(updateDoc(doc(alice, 'users/bob'), { planInvites: [], subscriptionTier: 'pro' })));

  // ───────────────────────── Venue stats ─────────────────────────
  console.log('\nVenue stats:');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'venueStats/place123'), { plansCount: 3, peopleCount: 12 });
  });
  await check('signed-in user CAN read venue stats',
    assertSucceeds(getDoc(doc(alice, 'venueStats/place123'))));
  await check('client CANNOT write venue stats',
    assertFails(setDoc(doc(alice, 'venueStats/place123'), { plansCount: 999 })));

  // ───────────────────────── Decorations & stickers catalog ─────────────────────────
  console.log('\nCatalog:');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'decorations/toy-kitty-ears'), { name: 'Kitty Ears', pack: 'toy', active: true });
    await setDoc(doc(ctx.firestore(), 'stickers/pixel-wave'), { name: 'Wave', pack: 'pixel', active: true });
    await setDoc(doc(ctx.firestore(), 'users/alice'), { displayName: 'Alice' }, { merge: true });
  });
  await check('signed-in user CAN read decorations',
    assertSucceeds(getDoc(doc(bob, 'decorations/toy-kitty-ears'))));
  await check('signed-in user CAN read stickers',
    assertSucceeds(getDoc(doc(bob, 'stickers/pixel-wave'))));
  await check('client CANNOT write decorations',
    assertFails(setDoc(doc(bob, 'decorations/evil'), { name: 'x' })));
  await check('client CANNOT write stickers',
    assertFails(setDoc(doc(bob, 'stickers/evil'), { name: 'x' })));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'banners/banner-neon-rain'), { name: 'Neon Rain', pack: 'scenic', active: true });
  });
  await check('signed-in user CAN read banners',
    assertSucceeds(getDoc(doc(bob, 'banners/banner-neon-rain'))));
  await check('client CANNOT write banners',
    assertFails(setDoc(doc(bob, 'banners/evil'), { name: 'x' })));
  await check('owner CAN set own decorationId',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { decorationId: 'toy-kitty-ears' })));
  await check("user CANNOT set someone else's decorationId",
    assertFails(updateDoc(doc(bob, 'users/alice'), { decorationId: 'mixed-flame-ring' })));

  // ───────────────────────── DM inbox listing ─────────────────────────
  // The inbox (and the unread-DM dot) LIST rooms with
  // where('participants','array-contains',uid). Room-id based checks can't be
  // proven for a list query, so this needs its own `allow list` rule.
  console.log('\nDM inbox:');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'chats/dm__alice__bob'), { participants: ['alice', 'bob'], kind: 'dm' });
    await setDoc(doc(ctx.firestore(), 'chats/dm__carol__dave'), { participants: ['carol', 'dave'], kind: 'dm' });
  });
  await check('user CAN list their own DM rooms (inbox query)',
    assertSucceeds(getDocs(query(collection(alice, 'chats'), where('participants', 'array-contains', 'alice')))));
  await check("user CANNOT list someone else's DM rooms",
    assertFails(getDocs(query(collection(alice, 'chats'), where('participants', 'array-contains', 'carol')))));
  await check('user CANNOT list all chat rooms unfiltered',
    assertFails(getDocs(collection(alice, 'chats'))));

  // ───────────────────────── Pin + reports ─────────────────────────
  console.log('\nPin + reports:');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'plans/pinplan'), {
      title: 'Pin me', createdBy: 'alice', participants: ['alice', 'bob'], votes: [],
      requiredVotes: 3, isPublic: false, status: 'pending',
    });
  });
  await check('participant CAN pin a plan (pinnedBy)',
    assertSucceeds(updateDoc(doc(bob, 'plans/pinplan'), { pinnedBy: ['bob'] })));
  await check('outsider CANNOT pin a plan',
    assertFails(updateDoc(doc(carol, 'plans/pinplan'), { pinnedBy: ['carol'] })));
  await check('signed-in user CAN file a report as themselves',
    assertSucceeds(addDoc(collection(bob, 'reports'), { planId: 'pinplan', reporterId: 'bob', reason: 'spam', status: 'pending' })));
  await check('user CANNOT file a report as someone else',
    assertFails(addDoc(collection(bob, 'reports'), { planId: 'pinplan', reporterId: 'alice', reason: 'spam', status: 'pending' })));
  await check('user CANNOT read reports',
    assertFails(getDocs(collection(bob, 'reports'))));

  // ───────────────────────── Quorum venue reviews ─────────────────────────
  console.log('\nVenue reviews:');
  const rev = (who, extra = {}) => ({ rating: 4, text: 'Great spot', authorId: who, authorName: who, ...extra });
  await check('user CAN write their own venue review',
    assertSucceeds(setDoc(doc(bob, 'venueReviews/place1/reviews/bob'), rev('bob'))));
  await check('anyone signed in CAN read venue reviews',
    assertSucceeds(getDocs(collection(carol, 'venueReviews/place1/reviews'))));
  await check("user CANNOT write a review as someone else",
    assertFails(setDoc(doc(bob, 'venueReviews/place1/reviews/carol'), rev('carol'))));
  await check('review rating must be 1-5',
    assertFails(setDoc(doc(carol, 'venueReviews/place1/reviews/carol'), rev('carol', { rating: 9 }))));
  await check('review text is capped at 500 chars',
    assertFails(setDoc(doc(carol, 'venueReviews/place1/reviews/carol'), rev('carol', { text: 'x'.repeat(501) }))));
  await check('review cannot carry extra fields',
    assertFails(setDoc(doc(carol, 'venueReviews/place1/reviews/carol'), rev('carol', { verified: true }))));
  await check('user CAN delete their own review',
    assertSucceeds(deleteDoc(doc(bob, 'venueReviews/place1/reviews/bob'))));

  // ───────────────────────── Live location ─────────────────────────
  console.log('\nLive location:');
  const loc = (extra = {}) => ({ lat: -26.1, lng: 28.05, accuracy: 12, speed: 1.4, heading: 90, moving: true, updatedAt: serverTimestamp(), viewers: ['bob'], ...extra });
  await check('user CAN share their own location',
    assertSucceeds(setDoc(doc(alice, 'liveLocations/alice'), loc())));
  await check('user CANNOT write someone else\'s location',
    assertFails(setDoc(doc(bob, 'liveLocations/alice'), loc())));
  await check('a named viewer CAN read the location',
    assertSucceeds(getDoc(doc(bob, 'liveLocations/alice'))));
  await check('a non-viewer CANNOT read the location',
    assertFails(getDoc(doc(carol, 'liveLocations/alice'))));
  await check('viewer CAN list locations shared with them',
    assertSucceeds(getDocs(query(collection(bob, 'liveLocations'), where('viewers', 'array-contains', 'bob')))));
  await check('nobody CAN list every location',
    assertFails(getDocs(collection(carol, 'liveLocations'))));
  await check('location cannot carry extra fields',
    assertFails(setDoc(doc(alice, 'liveLocations/alice'), loc({ note: 'hi' }))));
  await check('latitude must be in range',
    assertFails(setDoc(doc(alice, 'liveLocations/alice'), loc({ lat: 200 }))));
  await check('updatedAt must be the server time',
    assertFails(setDoc(doc(alice, 'liveLocations/alice'), loc({ updatedAt: new Date(0) }))));
  await check('user CAN stop sharing (delete)',
    assertSucceeds(deleteDoc(doc(alice, 'liveLocations/alice'))));

  // ─────────────── 2026-10 review fixes (the exact writes the screens send) ───────────────
  const { arrayUnion, arrayRemove } = require('firebase/firestore');
  const mallory = testEnv.authenticatedContext('mallory').firestore();
  async function seedReview() {
    await seed();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/alice'), {
        displayName: 'Alice', friends: ['bob'], friendRequests: [], blockedUsers: ['mallory'],
      });
      await setDoc(doc(db, 'users/alice/private/info'), { pushToken: 'ExponentPushToken[x]' });
      await setDoc(doc(db, 'chats/dm__alice__bob'), { participants: ['alice', 'bob'], kind: 'dm' });
      await setDoc(doc(db, 'chats/dm__alice__bob/messages/m1'), { text: 'secret', senderId: 'alice' });
      await setDoc(doc(db, 'chats/global/messages/g1'), { text: 'hi', senderId: 'alice' });
      await setDoc(doc(db, 'plans/committed'), {
        createdBy: 'alice', isPublic: true, participants: ['alice', 'bob'], votes: ['alice', 'bob'],
        requiredVotes: 3, status: 'pending', title: 'Committed',
      });
    });
  }

  console.log('\nReview fixes — joining & quorum integrity:');
  await seedReview();
  await check('Discover Join (participants + vote in one write) succeeds',
    assertSucceeds(updateDoc(doc(carol, 'plans/pub1'), { participants: arrayUnion('carol'), votes: arrayUnion('carol') })));
  await check('joining cannot add someone else\'s vote',
    assertFails(updateDoc(doc(dave, 'plans/pub1'), { participants: arrayUnion('dave'), votes: arrayUnion('dave', 'bob') })));
  await check('creator CAN edit the title after others voted',
    assertSucceeds(updateDoc(doc(alice, 'plans/committed'), { title: 'Renamed' })));
  await check('creator CANNOT change the goal after others voted',
    assertFails(updateDoc(doc(alice, 'plans/committed'), { requiredVotes: 2 })));
  await check('creator CANNOT move the deadline after others voted',
    assertFails(updateDoc(doc(alice, 'plans/committed'), { voteDeadline: '2030-01-01T00:00:00Z' })));
  await check('creator CAN change the goal while only they have voted',
    assertSucceeds(updateDoc(doc(alice, 'plans/noquorum'), { requiredVotes: 2 })));
  await check('creator CANNOT stuff votes',
    assertFails(updateDoc(doc(alice, 'plans/noquorum'), { votes: ['alice', 'x', 'y'] })));
  await check('creator CANNOT mark a short plan confirmed',
    assertFails(updateDoc(doc(alice, 'plans/noquorum'), { status: 'confirmed' })));
  await check('creator CAN still invite a participant',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv2'), { participants: arrayUnion('bob') })));

  console.log('\nReview fixes — features that must keep working:');
  await seedReview();
  await check('Report a plan', assertSucceeds(addDoc(collection(carol, 'reports'),
    { planId: 'pub1', reporterId: 'carol', reason: 'Spam or scam', status: 'pending', createdAt: serverTimestamp() })));
  await check('Rate host (participant)', assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { 'hostRatings.bob': 5 })));
  await check('Pin (participant, not creator)', assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { pinnedBy: arrayUnion('bob') })));
  // Accepting a request goes through the acceptFriendRequest function now.
  await check('unfriend: remove yourself from their friends',
    assertSucceeds(updateDoc(doc(bob, 'users/alice'), { friends: arrayRemove('bob') })));
  await check('send a friend request',
    assertSucceeds(updateDoc(doc(dave, 'users/alice'), { friendRequests: arrayUnion({ fromId: 'dave', fromName: 'Dave' }) })));

  console.log('\nReview fixes — security holes:');
  await seedReview();
  await check('outsider CANNOT add themselves to an existing DM',
    assertFails(setDoc(doc(carol, 'chats/dm__alice__bob'), { participants: ['carol'] }, { merge: true })));
  await check('outsider CANNOT read the DM',
    assertFails(getDoc(doc(carol, 'chats/dm__alice__bob/messages/m1'))));
  await check('outsider CANNOT create a DM room for two other people',
    assertFails(setDoc(doc(carol, 'chats/dm__bob__dave'), { participants: ['bob', 'dave'], kind: 'dm' })));
  await check('outsider CANNOT create a DM room under a mismatched id',
    assertFails(setDoc(doc(carol, 'chats/dm__alice__bob2'), { participants: ['alice', 'carol'], kind: 'dm' })));
  await check('member CAN open a new DM (the app\'s merge write)',
    assertSucceeds(setDoc(doc(bob, 'chats/dm__bob__carol'), { participants: ['bob', 'carol'], kind: 'dm' }, { merge: true })));
  await check('member CAN re-open an existing DM (same participants)',
    assertSucceeds(setDoc(doc(bob, 'chats/dm__alice__bob'), { participants: ['alice', 'bob'], kind: 'dm', lastMessage: 'yo' }, { merge: true })));
  await check('member CANNOT change who is in a DM',
    assertFails(updateDoc(doc(bob, 'chats/dm__alice__bob'), { participants: ['bob', 'carol'] })));
  await check('anyone CANNOT read another user\'s private info',
    assertFails(getDoc(doc(carol, 'users/alice/private/info'))));
  await check('owner CAN read their private info',
    assertSucceeds(getDoc(doc(alice, 'users/alice/private/info'))));
  await check('owner CAN write their push token privately',
    assertSucceeds(setDoc(doc(alice, 'users/alice/private/info'), { pushToken: 'ExponentPushToken[y]' }, { merge: true })));
  await check('blocked user CANNOT remove themselves from the block list',
    assertFails(updateDoc(doc(mallory, 'users/alice'), { blockedUsers: arrayRemove('mallory') })));
  await check('blocked user CANNOT send a friend request',
    assertFails(updateDoc(doc(mallory, 'users/alice'), { friendRequests: arrayUnion({ fromId: 'mallory', fromName: 'M' }) })));
  await check('anyone CANNOT add themselves to your friends (accept is server-side)',
    assertFails(updateDoc(doc(carol, 'users/alice'), { friends: arrayUnion('carol') })));
  await check('anyone CANNOT swap themselves into your friends while removing',
    assertFails(updateDoc(doc(bob, 'users/alice'), { friends: ['carol'] })));
  await check('anyone CANNOT write your sentRequests',
    assertFails(updateDoc(doc(carol, 'users/alice'), { sentRequests: arrayUnion('carol') })));
  await check('owner CAN record who they sent a request to',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { sentRequests: arrayUnion('dave') })));
  await check('CANNOT create a plan whose id is a DM room (it would open that DM)',
    assertFails(setDoc(doc(carol, 'plans/dm__alice__bob'), { createdBy: 'carol', participants: ['carol'], votes: [], requiredVotes: 2, title: 'x', status: 'pending' })));
  await check('CANNOT create a plan with the global room id',
    assertFails(setDoc(doc(carol, 'plans/global'), { createdBy: 'carol', participants: ['carol'], votes: [], requiredVotes: 2, title: 'x', status: 'pending' })));
  await check('others CANNOT remove a third person from your friends',
    assertFails(updateDoc(doc(carol, 'users/alice'), { friends: arrayRemove('bob') })));
  await check('CANNOT post a message as someone else',
    assertFails(addDoc(collection(carol, 'chats/global/messages'), { text: 'x', senderId: 'alice' })));
  await check('CAN post a message as yourself',
    assertSucceeds(addDoc(collection(carol, 'chats/global/messages'), { text: 'x', senderId: 'carol' })));
  await check('CANNOT delete someone else\'s global message',
    assertFails(deleteDoc(doc(carol, 'chats/global/messages/g1'))));
  await check('CAN react to someone else\'s message',
    assertSucceeds(updateDoc(doc(carol, 'chats/global/messages/g1'), { 'reactions.love': arrayUnion('carol') })));
  await check('CANNOT edit someone else\'s message text',
    assertFails(updateDoc(doc(carol, 'chats/global/messages/g1'), { text: 'edited' })));
  await check('sender CAN delete their own message',
    assertSucceeds(deleteDoc(doc(alice, 'chats/global/messages/g1'))));

  // ─────────────────────────────── SOS ───────────────────────────────
  console.log('\nSOS contacts & alerts:');
  await seedReview();
  const sosLink = (owner, contact, extra = {}) => ({
    ownerId: owner, contactId: contact, ownerName: owner, contactName: contact, status: 'pending', createdAt: serverTimestamp(), ...extra,
  });
  await check('owner CAN ask a friend to be their SOS contact',
    assertSucceeds(setDoc(doc(bob, 'sosLinks/bob__carol'), sosLink('bob', 'carol'))));
  await check('CANNOT create a link in someone else\'s name',
    assertFails(setDoc(doc(bob, 'sosLinks/carol__dave'), sosLink('carol', 'dave'))));
  await check('CANNOT create a link under a mismatched id',
    assertFails(setDoc(doc(bob, 'sosLinks/bob__x'), sosLink('bob', 'dave'))));
  await check('CANNOT create a link already accepted',
    assertFails(setDoc(doc(bob, 'sosLinks/bob__dave'), sosLink('bob', 'dave', { status: 'accepted' }))));
  await check('someone you blocked CANNOT ask you',
    assertFails(setDoc(doc(mallory, 'sosLinks/mallory__alice'), sosLink('mallory', 'alice'))));
  await check('the owner CANNOT accept on the contact\'s behalf',
    assertFails(updateDoc(doc(bob, 'sosLinks/bob__carol'), { status: 'accepted' })));
  await check('the contact CAN accept',
    assertSucceeds(updateDoc(doc(carol, 'sosLinks/bob__carol'), { status: 'accepted', respondedAt: serverTimestamp() })));
  await check('an outsider CANNOT read the link',
    assertFails(getDoc(doc(dave, 'sosLinks/bob__carol'))));
  await check('both sides CAN read it',
    Promise.all([getDoc(doc(bob, 'sosLinks/bob__carol')), getDoc(doc(carol, 'sosLinks/bob__carol'))]));

  const alertDoc = (contacts, extra = {}) => ({
    ownerId: 'bob', ownerName: 'Bob', contacts, status: 'active', startedAt: serverTimestamp(),
    lat: -26.1, lng: 28.0, accuracy: 10, updatedAt: serverTimestamp(), acks: {}, ...extra,
  });
  await check('owner CAN raise an alert to accepted contacts',
    assertSucceeds(setDoc(doc(bob, 'sosAlerts/a1'), alertDoc(['carol']))));
  await check('CANNOT alert someone who never accepted (stalking guard)',
    assertFails(setDoc(doc(bob, 'sosAlerts/a2'), alertDoc(['carol', 'dave']))));
  await check('CANNOT raise an alert for someone else',
    assertFails(setDoc(doc(carol, 'sosAlerts/a3'), { ...alertDoc(['bob']), ownerId: 'bob' })));
  await check('a contact CAN watch the alert',
    assertSucceeds(getDoc(doc(carol, 'sosAlerts/a1'))));
  await check('a contact CAN list their alerts',
    assertSucceeds(getDocs(query(collection(carol, 'sosAlerts'), where('contacts', 'array-contains', 'carol')))));
  await check('an outsider CANNOT see the alert',
    assertFails(getDoc(doc(dave, 'sosAlerts/a1'))));
  await check('owner CAN update their live location',
    assertSucceeds(updateDoc(doc(bob, 'sosAlerts/a1'), { lat: -26.2, lng: 28.1, accuracy: 8, updatedAt: serverTimestamp() })));
  await check('owner CANNOT add contacts mid-alert',
    assertFails(updateDoc(doc(bob, 'sosAlerts/a1'), { contacts: ['carol', 'dave'] })));
  await check('a contact CAN say they are coming',
    assertSucceeds(updateDoc(doc(carol, 'sosAlerts/a1'), { 'acks.carol': 'coming' })));
  await check('a contact CANNOT ack for someone else',
    assertFails(updateDoc(doc(carol, 'sosAlerts/a1'), { 'acks.dave': 'coming' })));
  await check('a contact CANNOT move the pin',
    assertFails(updateDoc(doc(carol, 'sosAlerts/a1'), { lat: 0 })));
  await check('owner CAN end it',
    assertSucceeds(updateDoc(doc(bob, 'sosAlerts/a1'), { status: 'resolved', resolvedAt: serverTimestamp() })));
  await check('nobody CAN delete an alert',
    assertFails(deleteDoc(doc(bob, 'sosAlerts/a1'))));

  // ─────────────── Plan coordination: find a time, waitlist, members ───────────────
  async function seedCoordination() {
    await seed();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const options = [
        { id: 'o1', start: '2030-01-04T17:00:00.000Z', count: 0 },
        { id: 'o2', start: '2030-01-05T17:00:00.000Z', count: 0 },
      ];
      await setDoc(doc(db, 'plans/timeplan'), {
        createdBy: 'alice', isPublic: false, participants: ['alice', 'bob'], votes: [],
        requiredVotes: 2, status: 'pending', title: 'Find a time', date: 'Finding a time', dateTimestamp: null,
        timeOptions: options, timeZone: 'Africa/Johannesburg',
      });
      await setDoc(doc(db, 'plans/lockedtime'), {
        createdBy: 'alice', isPublic: false, participants: ['alice', 'bob'], votes: ['alice'],
        requiredVotes: 2, status: 'confirmed', title: 'Locked', timeOptions: options, lockedOptionId: 'o1',
        dateTimestamp: '2030-01-04T17:00:00.000Z',
      });
      await setDoc(doc(db, 'plans/fullpub'), {
        createdBy: 'alice', isPublic: true, participants: ['alice', 'bob'], votes: ['alice'],
        requiredVotes: 3, status: 'pending', title: 'Full', maxParticipants: 2,
      });
      await setDoc(doc(db, 'plans/queuepub'), {
        createdBy: 'alice', isPublic: true, participants: ['alice', 'bob'], votes: ['alice'],
        requiredVotes: 3, status: 'pending', title: 'Queue', maxParticipants: 3, waitlist: ['dave'],
      });
      await setDoc(doc(db, 'plans/waitpriv'), {
        createdBy: 'alice', isPublic: false, participants: ['alice'], votes: ['alice'],
        requiredVotes: 2, status: 'pending', title: 'Waiting', maxParticipants: 1, waitlist: ['dave'],
      });
      await setDoc(doc(db, 'chats/waitpriv/messages/w1'), { text: 'members only', senderId: 'alice' });
    });
  }
  const member = (extra = {}) => ({ availability: ['o1'], plusOnes: 1, updatedAt: serverTimestamp(), ...extra });
  const trip = (extra = {}) => ({
    mode: 'drive', lat: -26.1, lng: 28.0, etaMinutes: 12, startedAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
  });

  console.log('\nCoordination — member records:');
  await seedCoordination();
  await check('participant CAN write their own member record',
    assertSucceeds(setDoc(doc(bob, 'plans/timeplan/members/bob'), member())));
  await check('participant CANNOT write someone else\'s member record',
    assertFails(setDoc(doc(bob, 'plans/timeplan/members/alice'), member())));
  await check('outsider CANNOT write a member record',
    assertFails(setDoc(doc(carol, 'plans/timeplan/members/carol'), member())));
  await check('member record CANNOT carry extra fields',
    assertFails(setDoc(doc(bob, 'plans/timeplan/members/bob'), member({ votes: ['x'] }))));
  await check('+1s are capped at 5',
    assertFails(setDoc(doc(bob, 'plans/timeplan/members/bob'), member({ plusOnes: 9 }))));
  await check('member updatedAt must be the server time',
    assertFails(setDoc(doc(bob, 'plans/timeplan/members/bob'), member({ updatedAt: new Date(0) }))));
  await check('participant CAN share "on my way"',
    assertSucceeds(setDoc(doc(bob, 'plans/timeplan/members/bob'), member({ onMyWay: trip() }), { merge: true })));
  await check('"on my way" needs a real travel mode',
    assertFails(setDoc(doc(bob, 'plans/timeplan/members/bob'), member({ onMyWay: trip({ mode: 'teleport' }) }))));
  await check('participant CAN read the plan\'s member records',
    assertSucceeds(getDocs(collection(bob, 'plans/timeplan/members'))));
  await check('outsider CANNOT read member records (locations)',
    assertFails(getDocs(collection(carol, 'plans/timeplan/members'))));
  await check('participant CAN delete their own member record',
    assertSucceeds(deleteDoc(doc(bob, 'plans/timeplan/members/bob'))));

  console.log('\nCoordination — find a time:');
  await seedCoordination();
  await check('CANNOT vote directly before the time locks',
    assertFails(updateDoc(doc(bob, 'plans/timeplan'), { votes: ['bob'] })));
  await check('CANNOT confirm a find-a-time plan by hand',
    assertFails(updateDoc(doc(bob, 'plans/timeplan'), { status: 'confirmed' })));
  await check('CAN vote once the time is locked',
    assertSucceeds(updateDoc(doc(bob, 'plans/lockedtime'), { votes: ['alice', 'bob'] })));
  await check('creator CANNOT set the locked option',
    assertFails(updateDoc(doc(alice, 'plans/timeplan'), { lockedOptionId: 'o1' })));
  await check('creator CANNOT rewrite the time options',
    assertFails(updateDoc(doc(alice, 'plans/timeplan'), { timeOptions: [] })));
  await check('creator CANNOT mark reminders sent',
    assertFails(updateDoc(doc(alice, 'plans/timeplan'), { reminders: { dayBefore: true } })));
  await check('creator CANNOT set a date before the time locks',
    assertFails(updateDoc(doc(alice, 'plans/timeplan'), { dateTimestamp: '2030-01-04T17:00:00.000Z' })));
  await check('creator CAN still rename a find-a-time plan',
    assertSucceeds(updateDoc(doc(alice, 'plans/timeplan'), { title: 'Braai' })));
  await check('CAN create a plan with 2 time options',
    assertSucceeds(setDoc(doc(dave, 'plans/newtime'), {
      createdBy: 'dave', isPublic: false, participants: ['dave'], votes: [], requiredVotes: 2, status: 'pending',
      timeOptions: [{ id: 'a', start: '2030-01-01T10:00:00.000Z', count: 0 }, { id: 'b', start: '2030-01-02T10:00:00.000Z', count: 0 }],
      timeZone: 'Africa/Johannesburg',
    })));
  await check('CANNOT create a plan with a single time option',
    assertFails(setDoc(doc(dave, 'plans/newtime2'), {
      createdBy: 'dave', isPublic: false, participants: ['dave'], votes: [], requiredVotes: 2, status: 'pending',
      timeOptions: [{ id: 'a', start: '2030-01-01T10:00:00.000Z', count: 0 }],
    })));
  await check('CANNOT create a plan with a pre-filled waitlist',
    assertFails(setDoc(doc(dave, 'plans/newtime3'), {
      createdBy: 'dave', isPublic: true, participants: ['dave'], votes: [], requiredVotes: 2, status: 'pending', waitlist: ['x'],
    })));

  console.log('\nCoordination — capacity & waitlist:');
  await seedCoordination();
  await check('CANNOT self-join a full public plan',
    assertFails(updateDoc(doc(carol, 'plans/fullpub'), { participants: arrayUnion('carol') })));
  await check('CANNOT jump the waitlist on a public plan with a free spot',
    assertFails(updateDoc(doc(carol, 'plans/queuepub'), { participants: arrayUnion('carol') })));
  await check('CANNOT add yourself to a waitlist directly',
    assertFails(updateDoc(doc(carol, 'plans/fullpub'), { waitlist: ['carol'] })));
  await check('someone on the waitlist CAN read the private plan',
    assertSucceeds(getDoc(doc(dave, 'plans/waitpriv'))));
  await check('an outsider still CANNOT read it',
    assertFails(getDoc(doc(carol, 'plans/waitpriv'))));
  await check('someone on the waitlist CANNOT read the plan chat',
    assertFails(getDoc(doc(dave, 'chats/waitpriv/messages/w1'))));
  await check('someone on the waitlist CANNOT write a member record',
    assertFails(setDoc(doc(dave, 'plans/waitpriv/members/dave'), member())));
  await check('public join with room and no queue still works',
    assertSucceeds(updateDoc(doc(carol, 'plans/pub1'), { participants: arrayUnion('carol'), votes: arrayUnion('carol') })));

  console.log('\nNotification list:');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users/bob/notifications/chat-p1'), {
      type: 'chat', title: 'Braai', body: 'Alice: see you there', planId: 'p1', roomId: null, read: false, count: 3,
    });
  });
  await check('owner CAN read their notifications',
    assertSucceeds(getDocs(collection(bob, 'users/bob/notifications'))));
  await check('others CANNOT read your notifications',
    assertFails(getDocs(collection(carol, 'users/bob/notifications'))));
  await check('owner CAN mark one read',
    assertSucceeds(updateDoc(doc(bob, 'users/bob/notifications/chat-p1'), { read: true, count: 0 })));
  await check('owner CANNOT rewrite a notification',
    assertFails(updateDoc(doc(bob, 'users/bob/notifications/chat-p1'), { body: 'forged' })));
  await check('nobody CAN create notifications from the app',
    assertFails(setDoc(doc(alice, 'users/bob/notifications/x'), { type: 'chat', title: 'x', body: 'x', read: false, count: 1 })));
  await check('owner CAN clear a notification',
    assertSucceeds(deleteDoc(doc(bob, 'users/bob/notifications/chat-p1'))));

  // ─────────────── Phase 2: free now, ideas, squads, weekly plans ───────────────
  const { Timestamp } = require('firebase/firestore');
  const inHours = (h) => Timestamp.fromMillis(Date.now() + h * 3600 * 1000);
  const freeDoc = (extra = {}) => ({
    window: 'tonight', note: 'down for food', from: inHours(0), until: inHours(5),
    timeZone: 'Africa/Johannesburg', viewers: ['bob'], updatedAt: serverTimestamp(), ...extra,
  });

  console.log('\nFree now:');
  await check('owner CAN say they are free',
    assertSucceeds(setDoc(doc(alice, 'freeNow/alice'), freeDoc())));
  await check('CANNOT set someone else as free',
    assertFails(setDoc(doc(bob, 'freeNow/alice'), freeDoc())));
  await check('a friend named in viewers CAN see it',
    assertSucceeds(getDoc(doc(bob, 'freeNow/alice'))));
  await check('someone not named CANNOT see it',
    assertFails(getDoc(doc(carol, 'freeNow/alice'))));
  await check('friends CAN list who is free for them',
    assertSucceeds(getDocs(query(collection(bob, 'freeNow'), where('viewers', 'array-contains', 'bob')))));
  await check('free status must end in the future',
    assertFails(setDoc(doc(alice, 'freeNow/alice'), freeDoc({ until: inHours(-1), from: inHours(-2) }))));
  await check('free status ends within a week',
    assertFails(setDoc(doc(alice, 'freeNow/alice'), freeDoc({ until: inHours(24 * 8) }))));
  await check('free window must be tonight or weekend',
    assertFails(setDoc(doc(alice, 'freeNow/alice'), freeDoc({ window: 'forever' }))));
  await check('free status CANNOT carry extra fields',
    assertFails(setDoc(doc(alice, 'freeNow/alice'), freeDoc({ lat: 1 }))));
  await check('owner CAN clear it',
    assertSucceeds(deleteDoc(doc(alice, 'freeNow/alice'))));

  console.log('\nIdeas board:');
  const ideaDoc = (extra = {}) => ({
    text: 'Sushi at Kampai', createdBy: 'alice', createdByName: 'Alice', audience: ['alice', 'bob'],
    keen: ['alice'], threshold: 3, status: 'open', createdAt: serverTimestamp(), ...extra,
  });
  await check('anyone CAN post an idea to their friends',
    assertSucceeds(setDoc(doc(alice, 'ideas/i1'), ideaDoc())));
  await check('CANNOT post an idea as someone else',
    assertFails(setDoc(doc(bob, 'ideas/i2'), ideaDoc({ createdBy: 'alice' }))));
  await check('CANNOT post an idea already "planned"',
    assertFails(setDoc(doc(alice, 'ideas/i3'), ideaDoc({ status: 'planned' }))));
  await check('CANNOT pre-fill other people as keen',
    assertFails(setDoc(doc(alice, 'ideas/i4'), ideaDoc({ keen: ['alice', 'bob'] }))));
  await check('a friend in the audience CAN read it',
    assertSucceeds(getDoc(doc(bob, 'ideas/i1'))));
  await check('an outsider CANNOT read it',
    assertFails(getDoc(doc(carol, 'ideas/i1'))));
  await check('a friend CAN say "I\'d go"',
    assertSucceeds(updateDoc(doc(bob, 'ideas/i1'), { keen: arrayUnion('bob') })));
  await check('a friend CANNOT add someone else as keen',
    assertFails(updateDoc(doc(bob, 'ideas/i1'), { keen: arrayUnion('carol') })));
  await check('a friend CANNOT edit the text',
    assertFails(updateDoc(doc(bob, 'ideas/i1'), { text: 'Pizza' })));
  await check('a friend CANNOT mark it planned',
    assertFails(updateDoc(doc(bob, 'ideas/i1'), { status: 'planned', planId: 'p' })));
  await check('the creator CAN archive it',
    assertSucceeds(updateDoc(doc(alice, 'ideas/i1'), { status: 'archived' })));
  await check('"I\'d go" closes once archived',
    assertFails(updateDoc(doc(bob, 'ideas/i1'), { keen: arrayRemove('bob') })));
  await check('only the creator CAN delete it',
    assertFails(deleteDoc(doc(bob, 'ideas/i1'))));

  console.log('\nSquads:');
  const squadDoc = (extra = {}) => ({
    name: '5-a-side', emoji: '⚽', members: ['alice', 'bob', 'carol'], createdBy: 'alice', createdAt: serverTimestamp(), ...extra,
  });
  await check('anyone CAN start a squad with themselves in it',
    assertSucceeds(setDoc(doc(alice, 'squads/s1'), squadDoc())));
  await check('CANNOT start a squad without being in it',
    assertFails(setDoc(doc(alice, 'squads/s2'), squadDoc({ members: ['bob'] }))));
  await check('a member CAN read the squad',
    assertSucceeds(getDoc(doc(bob, 'squads/s1'))));
  await check('an outsider CANNOT read it',
    assertFails(getDoc(doc(dave, 'squads/s1'))));
  await check('members CAN list their squads',
    assertSucceeds(getDocs(query(collection(bob, 'squads'), where('members', 'array-contains', 'bob')))));
  await check('the creator CAN add people',
    assertSucceeds(updateDoc(doc(alice, 'squads/s1'), { members: arrayUnion('dave') })));
  await check('a member CANNOT add people',
    assertFails(updateDoc(doc(bob, 'squads/s1'), { members: arrayUnion('mallory') })));
  await check('a member CANNOT remove someone else',
    assertFails(updateDoc(doc(bob, 'squads/s1'), { members: arrayRemove('carol') })));
  await check('a member CAN leave',
    assertSucceeds(updateDoc(doc(carol, 'squads/s1'), { members: arrayRemove('carol') })));
  await check('the creator CANNOT drop themselves',
    assertFails(updateDoc(doc(alice, 'squads/s1'), { members: arrayRemove('alice') })));

  console.log('\nWeekly squad plans:');
  const recDoc = (extra = {}) => ({
    squadId: 's1', title: 'Sunday 5-a-side', location: 'Zoo Lake', requiredVotes: 6, weekday: 0, time: '19:00',
    timeZone: 'Africa/Johannesburg', leadDays: 3, active: true, createdBy: 'bob', createdAt: serverTimestamp(), ...extra,
  });
  await check('a squad member CAN add a weekly plan',
    assertSucceeds(setDoc(doc(bob, 'recurringPlans/r1'), recDoc())));
  await check('someone outside the squad CANNOT',
    assertFails(setDoc(doc(mallory, 'recurringPlans/r2'), recDoc({ createdBy: 'mallory' }))));
  await check('the time must be HH:mm',
    assertFails(setDoc(doc(bob, 'recurringPlans/r3'), recDoc({ time: '7pm' }))));
  await check('CANNOT pre-set what the server tracks',
    assertFails(setDoc(doc(bob, 'recurringPlans/r4'), recDoc({ lastCreatedFor: '2030-01-01' }))));
  await check('squad members CAN list the squad\'s weekly plans',
    assertSucceeds(getDocs(query(collection(dave, 'recurringPlans'), where('squadId', '==', 's1')))));
  await check('the squad creator CAN pause it',
    assertSucceeds(updateDoc(doc(alice, 'recurringPlans/r1'), { active: false })));
  await check('another member CANNOT edit it',
    assertFails(updateDoc(doc(dave, 'recurringPlans/r1'), { title: 'Hijacked' })));
  await check('nobody CAN write lastCreatedFor from the app',
    assertFails(updateDoc(doc(bob, 'recurringPlans/r1'), { lastCreatedFor: '2030-01-01' })));
  await check('the one who added it CAN delete it',
    assertSucceeds(deleteDoc(doc(bob, 'recurringPlans/r1'))));

  // ─────────────── Phase 3: did it happen, chip in, stats ───────────────
  console.log('\nAfter the plan:');
  await seedCoordination();
  await check('a participant CAN say it happened',
    assertSucceeds(setDoc(doc(bob, 'plans/lockedtime/members/bob'), { happened: true, updatedAt: serverTimestamp() })));
  await check('"happened" must be true or false',
    assertFails(setDoc(doc(bob, 'plans/lockedtime/members/bob'), { happened: 'yes', updatedAt: serverTimestamp() })));
  await check('a participant CAN mark themselves paid',
    assertSucceeds(setDoc(doc(bob, 'plans/lockedtime/members/bob'), { paid: true, updatedAt: serverTimestamp() }, { merge: true })));
  await check('nobody CAN set the outcome from the app',
    assertFails(updateDoc(doc(alice, 'plans/lockedtime'), { happened: 'yes' })));
  await check('the host CAN set up chip in',
    assertSucceeds(updateDoc(doc(alice, 'plans/lockedtime'), { chipIn: { amount: 900, mode: 'split', payTo: 'PayShap 082 000 0000' } })));
  await check('chip in needs a real amount',
    assertFails(updateDoc(doc(alice, 'plans/lockedtime'), { chipIn: { amount: -5, mode: 'each', payTo: '' } })));
  await check('chip in mode is each or split',
    assertFails(updateDoc(doc(alice, 'plans/lockedtime'), { chipIn: { amount: 50, mode: 'whatever', payTo: '' } })));
  await check('a participant CANNOT set up chip in',
    assertFails(updateDoc(doc(bob, 'plans/lockedtime'), { chipIn: { amount: 1, mode: 'each', payTo: 'me' } })));
  await check('the host CAN confirm someone paid',
    assertSucceeds(updateDoc(doc(alice, 'plans/lockedtime'), { 'chipInConfirmed.bob': true })));
  await check('a participant CANNOT confirm payments',
    assertFails(updateDoc(doc(bob, 'plans/lockedtime'), { 'chipInConfirmed.alice': true })));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'userStats/bob'), { happened: 4, weekStreak: 2 });
  });
  await check('signed-in users CAN read stats',
    assertSucceeds(getDoc(doc(carol, 'userStats/bob'))));
  await check('nobody CAN write stats from the app',
    assertFails(setDoc(doc(bob, 'userStats/bob'), { happened: 999 })));

  // ───────────────────────── Phase 5: pinned messages ─────────────────────────
  console.log('\nPhase 5 — pinned messages:');
  await seed();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'chats/priv1'), { typing: {} });
    await setDoc(doc(ctx.firestore(), 'chats/global'), { typing: {} });
    await setDoc(doc(ctx.firestore(), 'chats/dm__alice__bob'), { participants: ['alice', 'bob'], kind: 'dm' });
  });
  const pin = (by, extra = {}) => ({ pinned: { id: 'm1', text: 'Meet at gate 3, bring cash', by, byName: 'Bob', at: serverTimestamp(), ...extra } });
  await check('someone in a plan chat CAN pin a message as themselves',
    assertSucceeds(setDoc(doc(bob, 'chats/priv1'), pin('bob'), { merge: true })));
  await check('a pin CANNOT claim someone else pinned it',
    assertFails(setDoc(doc(bob, 'chats/priv1'), pin('alice'), { merge: true })));
  await check('a pin CANNOT be longer than 200 characters',
    assertFails(setDoc(doc(bob, 'chats/priv1'), pin('bob', { text: 'x'.repeat(201) }), { merge: true })));
  await check('a pin CANNOT carry extra fields',
    assertFails(setDoc(doc(bob, 'chats/priv1'), pin('bob', { colour: 'red' }), { merge: true })));
  await check('anyone in the chat CAN unpin',
    assertSucceeds(setDoc(doc(alice, 'chats/priv1'), { pinned: null }, { merge: true })));
  await check('an outsider CANNOT pin in a plan chat',
    assertFails(setDoc(doc(carol, 'chats/priv1'), { pinned: { id: 'm1', text: 'hi', by: 'carol', byName: 'C', at: serverTimestamp() } }, { merge: true })));
  await check('nobody CAN pin in the global chat',
    assertFails(setDoc(doc(carol, 'chats/global'), { pinned: { id: 'm1', text: 'hi', by: 'carol', byName: 'C', at: serverTimestamp() } }, { merge: true })));
  await check('typing in the global chat still works',
    assertSucceeds(setDoc(doc(carol, 'chats/global'), { typing: { carol: serverTimestamp() } }, { merge: true })));
  await check('someone in a DM CAN pin',
    assertSucceeds(setDoc(doc(alice, 'chats/dm__alice__bob'), { pinned: { id: 'm9', text: 'Address: 12 Main Rd', by: 'alice', byName: 'Alice', at: serverTimestamp() } }, { merge: true })));
  await check('an outsider CANNOT pin in a DM',
    assertFails(setDoc(doc(carol, 'chats/dm__alice__bob'), { pinned: { id: 'm9', text: 'x', by: 'carol', byName: 'C', at: serverTimestamp() } }, { merge: true })));

  // ───────────────────────── Phase 5: bring list ─────────────────────────
  console.log('\nPhase 5 — bring list:');
  await seed();
  const item = (by, extra = {}) => ({ text: 'Ice', addedBy: by, bringer: null, createdAt: serverTimestamp(), ...extra });
  await check('someone in the plan CAN add something to bring',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/bring/ice'), item('bob'))));
  await check('they CAN add it already claimed by themselves',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/bring/meat'), item('bob', { text: 'Meat', bringer: 'bob', claimedAt: serverTimestamp() }))));
  await check('they CANNOT add it claimed by someone else',
    assertFails(setDoc(doc(bob, 'plans/priv1/bring/x1'), item('bob', { bringer: 'alice' }))));
  await check('they CANNOT add it as someone else',
    assertFails(setDoc(doc(bob, 'plans/priv1/bring/x2'), item('alice'))));
  await check('items CANNOT be empty or longer than 80 characters',
    assertFails(setDoc(doc(bob, 'plans/priv1/bring/x3'), item('bob', { text: 'x'.repeat(81) }))));
  await check('an outsider CANNOT add or read the list',
    assertFails(setDoc(doc(carol, 'plans/priv1/bring/x4'), item('carol'))));
  await check('an outsider CANNOT read the list',
    assertFails(getDoc(doc(carol, 'plans/priv1/bring/ice'))));
  await check('someone in the plan CAN claim what nobody is bringing',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv1/bring/ice'), { bringer: 'alice', claimedAt: serverTimestamp() })));
  await check('nobody CAN take over someone else\'s claim',
    assertFails(updateDoc(doc(bob, 'plans/priv1/bring/ice'), { bringer: 'bob', claimedAt: serverTimestamp() })));
  await check('you CANNOT put someone else down for it',
    assertFails(updateDoc(doc(bob, 'plans/priv1/bring/ice'), { bringer: 'carol', claimedAt: serverTimestamp() })));
  await check('you CAN let go of your own',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1/bring/meat'), { bringer: null, claimedAt: null })));
  await check('someone else CANNOT free your claim',
    assertFails(updateDoc(doc(bob, 'plans/priv1/bring/ice'), { bringer: null, claimedAt: null })));
  await check('the host CAN free anyone\'s claim',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv1/bring/meat'), { bringer: null, claimedAt: null })));
  await check('whoever added it CAN reword it',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1/bring/ice'), { text: '2 bags of ice' })));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'plans/priv1/bring/hostitem'), { text: 'Speaker', addedBy: 'alice', bringer: null });
  });
  await check('others CANNOT reword or remove what someone else added',
    assertFails(deleteDoc(doc(bob, 'plans/priv1/bring/hostitem'))));
  await check('the host CAN remove anything',
    assertSucceeds(deleteDoc(doc(alice, 'plans/priv1/bring/ice'))));

  // ───────────────────────── Phase 5: playlists ─────────────────────────
  console.log('\nPhase 5 — playlists:');
  await seed();
  const pl = (by, extra = {}) => ({ playlist: { url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', service: 'spotify', title: 'Braai bangers', image: 'https://i.scdn.co/image/ab67', addedBy: by, ...extra } });
  await check('someone in the plan CAN add a Spotify playlist',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), pl('bob'))));
  await check('a YouTube Music link works too',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), pl('bob', { url: 'https://music.youtube.com/playlist?list=PL1', service: 'youtube' }))));
  await check('other sites CANNOT be the playlist',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), pl('bob', { url: 'https://evil.example/playlist' }))));
  await check('a look-alike host CANNOT be the playlist',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), pl('bob', { url: 'https://open.spotify.com.evil.example/x' }))));
  await check('a playlist CANNOT claim someone else added it',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), pl('alice'))));
  await check('a playlist CANNOT carry a non-https cover',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), pl('bob', { image: 'http://x.example/a.jpg' }))));
  await check('someone in the plan CAN clear it',
    assertSucceeds(updateDoc(doc(bob, 'plans/priv1'), { playlist: null })));
  await check('the host\'s own edits are checked too',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), pl('alice', { url: 'https://evil.example/x' }))));
  await check('an outsider CANNOT add one',
    assertFails(updateDoc(doc(carol, 'plans/priv1'), pl('carol'))));

  // ───────────────────────── Phase 5: moment drop ─────────────────────────
  console.log('\nPhase 5 — moment drop:');
  await seed();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'plans/priv1'), { dropId: 'd1790000000000', dropSentAt: serverTimestamp() });
  });
  const shot = (extra = {}) => ({ url: 'https://example.com/p.jpg', uploadedBy: 'bob', createdAt: serverTimestamp(), ...extra });
  await check('a drop photo CAN name this plan\'s drop',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/moments/dropshot1'), shot({ drop: 'd1790000000000' }))));
  await check('a photo CANNOT claim a drop that didn\'t happen',
    assertFails(setDoc(doc(bob, 'plans/priv1/moments/dropshot2'), shot({ drop: 'd1' }))));
  await check('ordinary album photos still work',
    assertSucceeds(setDoc(doc(bob, 'plans/priv1/moments/dropshot3'), shot())));
  await check('nobody CAN set the drop time from the app',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { dropAt: serverTimestamp() })));
  await check('nobody CAN mark the drop sent from the app',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { dropSentAt: null })));
  await check('a new plan CANNOT arrive with a drop already set',
    assertFails(setDoc(doc(alice, 'plans/newdrop'), { createdBy: 'alice', participants: ['alice'], votes: ['alice'], requiredVotes: 2, status: 'pending', isPublic: false, dropId: 'd1' })));
  await check('the host CAN turn the drop off',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv1'), { noDrop: true })));
  await check('the drop switch is a yes/no',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { noDrop: 'please' })));
  await check('others in the plan CANNOT turn it off',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), { noDrop: false })));

  // ───────────────────────── Phase 5: tickets ─────────────────────────
  console.log('\nPhase 5 — tickets:');
  await seed();
  const ticket = (by, forUid, extra = {}) => ({
    forUid, uploadedBy: by, name: 'Ticket.pdf', path: `tickets/priv1/${forUid}/t1.pdf`, contentType: 'application/pdf', createdAt: serverTimestamp(), ...extra,
  });
  await check('someone in the plan CAN add a ticket for someone in it',
    assertSucceeds(setDoc(doc(alice, 'plans/priv1/tickets/t1'), ticket('alice', 'bob'))));
  await check('the person it\'s for CAN see it',
    assertSucceeds(getDoc(doc(bob, 'plans/priv1/tickets/t1'))));
  await check('whoever added it CAN see it',
    assertSucceeds(getDoc(doc(alice, 'plans/priv1/tickets/t1'))));
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await updateDoc(doc(ctx.firestore(), 'plans/priv1'), { participants: ['alice', 'bob', 'dave'] });
  });
  await check('others in the plan CANNOT see someone else\'s ticket',
    assertFails(getDoc(doc(dave, 'plans/priv1/tickets/t1'))));
  await check('a ticket CANNOT be for someone outside the plan',
    assertFails(setDoc(doc(alice, 'plans/priv1/tickets/t2'), ticket('alice', 'carol'))));
  await check('a ticket CANNOT point at someone else\'s folder',
    assertFails(setDoc(doc(alice, 'plans/priv1/tickets/t3'), ticket('alice', 'bob', { path: 'tickets/priv1/dave/t1.pdf' }))));
  await check('a ticket CANNOT point at another plan',
    assertFails(setDoc(doc(alice, 'plans/priv1/tickets/t4'), ticket('alice', 'bob', { path: 'tickets/other/bob/t1.pdf' }))));
  await check('tickets are PDFs or images',
    assertFails(setDoc(doc(alice, 'plans/priv1/tickets/t5'), ticket('alice', 'bob', { contentType: 'text/html' }))));
  await check('a ticket CANNOT be added as someone else',
    assertFails(setDoc(doc(bob, 'plans/priv1/tickets/t6'), ticket('alice', 'bob'))));
  await check('an outsider CANNOT add tickets',
    assertFails(setDoc(doc(carol, 'plans/priv1/tickets/t7'), ticket('carol', 'bob'))));
  await check('nobody CAN set the ticket reminder from the app',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { ticketsRemindedAt: serverTimestamp() })));
  await check('someone else in the plan CANNOT remove it',
    assertFails(deleteDoc(doc(dave, 'plans/priv1/tickets/t1'))));
  await check('the person it\'s for CAN remove it',
    assertSucceeds(deleteDoc(doc(bob, 'plans/priv1/tickets/t1'))));

  // ───────────────────────── Phase 5: multi-stop nights ─────────────────────────
  console.log('\nPhase 5 — multi-stop nights:');
  await seed();
  const stop = (name, extra = {}) => ({ name, lat: -26.14, lng: 28.04, placeId: null, at: null, ...extra });
  await check('the host CAN set 2–6 stops',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv1'), { stops: [stop('Marble'), stop('Kitchen Bar', { at: '2026-10-17T19:30:00.000Z' })], currentStop: 0 })));
  await check('the host CAN move everyone on',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv1'), { currentStop: 1 })));
  await check('the current stop CANNOT be past the last one',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { currentStop: 2 })));
  await check('one stop CANNOT be a night out (2 at least)',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { stops: [stop('Solo')], currentStop: 0 })));
  await check('seven stops is too many',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { stops: [1, 2, 3, 4, 5, 6, 7].map((n) => stop(`S${n}`)), currentStop: 0 })));
  await check('a stop needs a name and coordinates',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { stops: [stop('A'), { name: 'B' }] })));
  await check('a stop CANNOT carry extra fields',
    assertFails(updateDoc(doc(alice, 'plans/priv1'), { stops: [stop('A'), stop('B', { colour: 'red' })] })));
  await check('the host CAN clear the stops',
    assertSucceeds(updateDoc(doc(alice, 'plans/priv1'), { stops: null })));
  await check('others in the plan CANNOT change the stops',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), { stops: [stop('X'), stop('Y')] })));
  await check('others in the plan CANNOT move everyone on',
    assertFails(updateDoc(doc(bob, 'plans/priv1'), { currentStop: 0 })));

  // ── Can't make it (declines) ──
  console.log('\nDeclines');
  await seed();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'plans/rsvp1'), {
      createdBy: 'alice', isPublic: false, participants: ['alice', 'bob', 'carol'], votes: ['alice'],
      requiredVotes: 3, status: 'pending', title: 'RSVP',
    });
    await setDoc(doc(db, 'plans/rsvpft'), {
      createdBy: 'alice', isPublic: false, participants: ['alice', 'bob'], votes: [],
      requiredVotes: 2, status: 'pending', title: 'FT', timeOptions: [{ id: 'a' }, { id: 'b' }],
    });
    await setDoc(doc(db, 'plans/rsvppub'), {
      createdBy: 'alice', isPublic: true, participants: ['alice'], votes: ['alice'],
      requiredVotes: 3, status: 'pending', title: 'Pub',
    });
  });
  await check('a member CAN say they cannot make it',
    assertSucceeds(updateDoc(doc(bob, 'plans/rsvp1'), { declines: arrayUnion('bob') })));
  await check('they CAN switch to in (one write: vote in, decline out)',
    assertSucceeds(updateDoc(doc(bob, 'plans/rsvp1'), { votes: arrayUnion('bob'), declines: arrayRemove('bob') })));
  await check('and back to out',
    assertSucceeds(updateDoc(doc(bob, 'plans/rsvp1'), { votes: arrayRemove('bob'), declines: arrayUnion('bob') })));
  await check('they CANNOT be in and out at once',
    assertFails(updateDoc(doc(bob, 'plans/rsvp1'), { votes: arrayUnion('bob') })));
  await check('nobody CAN decline for someone else',
    assertFails(updateDoc(doc(bob, 'plans/rsvp1'), { declines: arrayUnion('carol') })));
  await check("nobody CAN clear someone else's decline",
    assertFails(updateDoc(doc(carol, 'plans/rsvp1'), { declines: [] })));
  await check('an outsider CANNOT decline a public plan they are not in',
    assertFails(updateDoc(doc(carol, 'plans/rsvppub'), { declines: arrayUnion('carol') })));
  await check('a find-a-time plan before lock refuses declines',
    assertFails(updateDoc(doc(bob, 'plans/rsvpft'), { declines: arrayUnion('bob') })));
  await check('leaving CAN clear your decline',
    assertSucceeds(updateDoc(doc(bob, 'plans/rsvp1'), { participants: arrayRemove('bob'), votes: arrayRemove('bob'), declines: arrayRemove('bob') })));
  await check('a plain vote still works with no declines change',
    assertSucceeds(updateDoc(doc(carol, 'plans/rsvp1'), { votes: arrayUnion('carol') })));
  await check('vote toggle plus arrayRemove on declines you are not in works',
    assertSucceeds(updateDoc(doc(carol, 'plans/rsvp1'), { votes: arrayRemove('carol'), declines: arrayRemove('carol') })));
  await check('the host CAN remove a member and their decline',
    assertSucceeds((async () => {
      await updateDoc(doc(carol, 'plans/rsvp1'), { declines: arrayUnion('carol') });
      await updateDoc(doc(alice, 'plans/rsvp1'), { participants: arrayRemove('carol'), declines: arrayRemove('carol') });
    })()));

  await testEnv.cleanup();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
