// Book My Function - Firebase web settings (public by design; the Firestore rules protect the data).
// If login or requests say "API key not valid" or "blocked":
//   Firebase console > Project settings > General > Your apps > Add app > Web (</>),
//   then copy the apiKey and appId it shows into the two lines below.
export const firebaseConfig = {
  apiKey: "AIzaSyBO4xcvl6YdI2-w64IZbk87oTOSOPiOV90",
  authDomain: "book-my-function-87cf8.firebaseapp.com",
  projectId: "book-my-function-87cf8",
  storageBucket: "book-my-function-87cf8.firebasestorage.app",
  messagingSenderId: "968384534667",
  appId: "1:968384534667:android:b2ceb80840442409305c8e"
};
export const CONTACT_WHATSAPP = "919682143939";
