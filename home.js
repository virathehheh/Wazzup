
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js";

import {
    getAuth,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js";

import {
    getFirestore,
    collection,
    getDocs,
    doc,
    getDoc,
    query,
    where,
    orderBy,
    limit
} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";

// =====================================
// FIREBASE
// =====================================

const firebaseConfig = {
    apiKey: "AIzaSyCmeHA37L-kwgt6FnrpqrXHvM7IjvsNVRs",
    authDomain: "wazzup-0021.firebaseapp.com",
    projectId: "wazzup-0021",
    storageBucket: "wazzup-0021.firebasestorage.app",
    messagingSenderId: "960018982217",
    appId: "1:960018982217:web:1a196e52060b2140a2e698"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// =====================================
// HTML ELEMENTS
// =====================================

const usersList = document.getElementById("usersList");
const userSearch = document.getElementById("userSearch");
const chatSubtitle = document.querySelector(".chat-subtitle");

let currentUser = null;
let previousChats = [];
let allUsers = [];
let usersLoaded = false;
let searchRequest = 0;

// =====================================
// PHOTO VIEWER
// =====================================

const photoViewer = document.createElement("div");

photoViewer.style.cssText = `
    display:none;
    position:fixed;
    inset:0;
    background:rgba(0,0,0,.96);
    z-index:99999;
    align-items:center;
    justify-content:center;
    padding:20px;
`;

const bigPhoto = document.createElement("img");

bigPhoto.style.cssText = `
    max-width:95%;
    max-height:85%;
    object-fit:contain;
`;

const closePhoto = document.createElement("button");
closePhoto.textContent = "✕";

closePhoto.style.cssText = `
    position:absolute;
    top:20px;
    right:22px;
    background:transparent;
    border:none;
    color:white;
    font-size:30px;
`;

photoViewer.append(bigPhoto, closePhoto);
document.body.appendChild(photoViewer);

function openPhoto(url) {
    if (!url) return;

    bigPhoto.src = url;
    photoViewer.style.display = "flex";
    document.body.style.overflow = "hidden";
}

function hidePhoto() {
    photoViewer.style.display = "none";
    bigPhoto.src = "";
    document.body.style.overflow = "";
}

closePhoto.addEventListener("click", hidePhoto);

photoViewer.addEventListener("click", event => {
    if (event.target === photoViewer) hidePhoto();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") hidePhoto();
});

// =====================================
// USER AVATAR
// =====================================

function createAvatar(user) {
    const avatar = document.createElement("div");
    avatar.className = "avatar";

    const photoURL =
        user.photoURL ||
        user.photoUrl ||
        user.profilePhoto;

    if (photoURL) {
        const image = document.createElement("img");

        image.src = photoURL;
        image.alt = "Profile Photo";

        image.style.cssText = `
            width:100%;
            height:100%;
            object-fit:cover;
            border-radius:50%;
        `;

        avatar.appendChild(image);
        avatar.style.cursor = "pointer";

        avatar.addEventListener("click", event => {
            event.stopPropagation();
            openPhoto(photoURL);
        });

    } else {
        avatar.textContent =
            (user.name || "U").trim().charAt(0).toUpperCase();
    }

    return avatar;
}

// =====================================
// DISPLAY USERS
// =====================================

function displayUsers(users, emptyMessage) {
    usersList.replaceChildren();

    if (users.length === 0) {
        const message = document.createElement("p");

        message.textContent = emptyMessage;
        message.style.cssText = `
            text-align:center;
            padding:20px;
            color:#888;
        `;

        usersList.appendChild(message);
        return;
    }

    users.forEach(user => {
        const item = document.createElement("div");
        item.className = "chat-item";

        item.addEventListener("click", () => {
            window.location.href =
                "chat.html?uid=" + encodeURIComponent(user.uid);
        });

        const avatar = createAvatar(user);

        const info = document.createElement("div");
        info.className = "chat-info";

        const name = document.createElement("h4");
        name.textContent = user.name || "Wazzup User";

        const username = document.createElement("p");
        username.textContent = "@" + (user.username || "user");

        info.append(name, username);

        const arrow = document.createElement("span");
        arrow.className = "chat-arrow";
        arrow.textContent = "›";

        item.append(avatar, info, arrow);
        usersList.appendChild(item);
    });
}

// =====================================
// LOAD ONLY REAL MESSAGE CHATS
// =====================================

async function loadPreviousChats() {
    usersList.textContent = "Loading messages...";

    const chatsQuery = query(
        collection(db, "chats"),
        where("participants", "array-contains", currentUser.uid)
    );

    const chatSnapshot = await getDocs(chatsQuery);

    const chatResults = [];

    for (const chatDoc of chatSnapshot.docs) {
        const chatData = chatDoc.data();
        const participants = chatData.participants || [];

        const otherUserId = participants.find(
            id => id !== currentUser.uid
        );

        if (!otherUserId) continue;

        // Check whether at least one actual message exists.
        const messagesQuery = query(
            collection(db, "chats", chatDoc.id, "messages"),
            orderBy("sentAt", "desc"),
            limit(1)
        );

        const messagesSnapshot = await getDocs(messagesQuery);

        // Empty chat documents are not displayed.
        if (messagesSnapshot.empty) continue;

        const latestMessage = messagesSnapshot.docs[0].data();

        const userSnapshot = await getDoc(
            doc(db, "users", otherUserId)
        );

        if (!userSnapshot.exists()) continue;

        const userData = userSnapshot.data();

        let lastMessageTime = 0;

        if (
            latestMessage.sentAt &&
            typeof latestMessage.sentAt.toMillis === "function"
        ) {
            lastMessageTime = latestMessage.sentAt.toMillis();
        }

        chatResults.push({
            ...userData,
            uid: otherUserId,
            lastMessageTime
        });
    }

    chatResults.sort(
        (a, b) => b.lastMessageTime - a.lastMessageTime
    );

    previousChats = chatResults;

    displayUsers(
        previousChats,
        "No messages yet. Search for someone to start chatting!"
    );
}

// =====================================
// LOAD USERS FOR SEARCH
// =====================================

async function loadAllUsers() {
    if (usersLoaded) return;

    const snapshot = await getDocs(collection(db, "users"));

    allUsers = [];

    snapshot.forEach(userDoc => {
        if (userDoc.id === currentUser.uid) return;

        allUsers.push({
            ...userDoc.data(),
            uid: userDoc.id
        });
    });

    usersLoaded = true;
}

// =====================================
// SEARCH USERS
// =====================================

userSearch.addEventListener("input", async () => {
    const searchText = userSearch.value
        .toLowerCase()
        .trim();

    const requestId = ++searchRequest;

    // Empty search: show previous message contacts.
    if (!searchText) {
        if (chatSubtitle) {
            chatSubtitle.textContent = "Recent chats";
        }

        displayUsers(
            previousChats,
            "No messages yet. Search for someone to start chatting!"
        );

        return;
    }

    if (chatSubtitle) {
        chatSubtitle.textContent = "Search results";
    }

    usersList.textContent = "Searching...";

    try {
        await loadAllUsers();

        // Ignore old search requests.
        if (requestId !== searchRequest) return;

        const filteredUsers = allUsers.filter(user => {
            const name = (user.name || "").toLowerCase();
            const username = (user.username || "").toLowerCase();

            return (
                name.includes(searchText) ||
                username.includes(searchText)
            );
        });

        displayUsers(filteredUsers, "No users found.");

    } catch (error) {
        console.error("Search error:", error);

        if (requestId === searchRequest) {
            usersList.textContent =
                "Search failed. Please try again.";
        }
    }
});

// =====================================
// AUTH
// =====================================

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "index.html";
        return;
    }

    currentUser = user;

    try {
        if (chatSubtitle) {
            chatSubtitle.textContent = "Recent chats";
        }

        await loadPreviousChats();

    } catch (error) {
        console.error("Home chat loading error:", error);

        usersList.textContent =
            "Could not load messages. Please refresh.";
    }
});
