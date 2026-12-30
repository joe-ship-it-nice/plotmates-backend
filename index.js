require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 3000;
app.use(cors());
app.use(express.json());

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
});

pool.query("SELECT 1")
    .then(() => {
        console.log("Database connected successfully");
    })
    .catch((error) => {
        console.error(error.message);
    });

app.get("/", (req, res) => {
    res.sendFile(__dirname + "/index.html");
});

app.get("/logo.png", (req, res) => {
    res.sendFile(__dirname + "/logo.png");
});

function verifyToken(req, res, next) {
    const authorization = req.get("Authorization") || "";
    const match = authorization.match(/^Bearer ([^\s]+)$/i);

    if (!match) {
        return res.status(401).json({
            message: "A Bearer token is required.",
        });
    }

    const token = match[1];

    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        req.user = payload;
        req.token = token;
        next();
    } catch (error) {
        return res.status(401).json({
            message: "Invalid or expired token.",
        });
    }
}

app.post("/signup", async (req, res) => {
    const { email, username, password } = req.body || {};

    const isNonEmptyString = (value) =>
        typeof value === "string" && value.trim().length > 0;

    if (!isNonEmptyString(email) || !isNonEmptyString(username) || !isNonEmptyString(password)) {
        return res.status(400).json({
            message: "Email, username, and password are required.",
        });
    }

    const cleanUsername = username.trim();

    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
        return res.status(400).json({
            message: "Username must be between 3 and 30 characters.",
        });
    }

    if (password.length < 8) {
        return res.status(400).json({
            message: "Password must be at least 8 characters.",
        });
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 12);

        const result = await pool.query(
            `INSERT INTO users (username, email, password_hash)
             VALUES ($1, $2, $3)
             RETURNING id, username, email, created_at`,
            [cleanUsername, email.trim().toLowerCase(), hashedPassword]
        );

        return res.status(201).json({
            message: "User registered successfully.",
            user: result.rows[0],
        });
    } catch (error) {
        if (error.code === "23505" && error.constraint === "users_email_key") {
            return res.status(409).json({
                message: "Email already registered.",
            });
        }
        return res.status(500).json({
            message: "An unexpected error occurred. Please try again.",
        });
    }
});

app.post("/login", async (req, res) => {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || typeof password !== "string" ||
        !email.trim() || !password) {
        return res.status(400).json({ message: "Email and password are required." });
    }

    try {
        const result = await pool.query(
            "SELECT id, username, email, password_hash FROM users WHERE email = $1",
            [email.trim().toLowerCase()]
        );

        const user = result.rows[0];

        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            return res.status(401).json({ message: "Invalid email or password." });
        }

        const token = jwt.sign(
            { id: user.id, username: user.username },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

        return res.json({
            message: "Login successful.",
            token,
            user: { id: user.id, username: user.username, email: user.email },
        });
    } catch (error) {
        return res.status(500).json({ message: "Something went wrong." });
    }
});

app.get("/profile", verifyToken, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT id, username, email FROM users WHERE id = $1",
            [req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "User not found.",
            });
        }

        return res.json({
            message: "Profile retrieved successfully.",
            user: result.rows[0],
        });
    } catch (error) {
        return res.status(500).json({
            message: "Something went wrong.",
        });
    }
});

app.get("/preferences", verifyToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const result = await pool.query(
            "SELECT dark_mode FROM preferences WHERE user_id = $1",
            [userId]
        );

        if (result.rows.length === 0) {
            return res.status(200).json({ dark_mode: false });
        }
        return res.status(200).json({ dark_mode: result.rows[0].dark_mode });
    } catch (err) {
        console.error("GET /preferences error:", err);
        return res.status(500).json({ error: "Failed to retrieve preference" });
    }
});

app.put("/preferences", verifyToken, async (req, res) => {
    const { dark_mode } = req.body || {};

    if (typeof dark_mode !== "boolean") {
        return res.status(400).json({
            message: "dark_mode must be a boolean (true or false).",
        });
    }

    try {
        const result = await pool.query(
            `INSERT INTO preferences (user_id, dark_mode)
             VALUES ($1, $2)
             ON CONFLICT (user_id)
             DO UPDATE SET dark_mode = EXCLUDED.dark_mode
             RETURNING user_id, dark_mode`,
            [req.user.id, dark_mode]
        );

        return res.status(200).json({
            dark_mode: result.rows[0].dark_mode,
        });
    } catch (error) {
        console.error("PUT /preferences error:", error.message, error.code);
        return res.status(500).json({
            message: "An unexpected error occurred. Please try again.",
        });
    }
});

app.get("/grow_logs", verifyToken, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                g.id,
                g.title,
                g.content,
                g.visibility,
                g.created_at,
                u.username
             FROM grow_logs AS g
             JOIN users AS u ON g.user_id = u.id
             WHERE g.visibility = 'public'
                OR g.user_id = $1
                OR (
                    g.visibility = 'plotmates-only'
                    AND EXISTS (
                        SELECT 1
                        FROM plotmates AS p
                        WHERE p.status = 'accepted'
                          AND (
                              (p.requester_id = $1 AND p.receiver_id = g.user_id)
                              OR
                              (p.receiver_id = $1 AND p.requester_id = g.user_id)
                          )
                    )
                )
             ORDER BY g.created_at DESC`,
            [req.user.id]
        );

        return res.json({ grow_logs: result.rows });
    } catch (error) {
        return res.status(500).json({
            message: "An unexpected error occurred. Please try again.",
        });
    }
});

app.post("/grow_logs", verifyToken, async (req, res) => {
    const { title, content, visibility } = req.body || {};

    const isText = (value) => typeof value === "string" && value.trim().length > 0;

    if (!isText(title) || !isText(content)) {
        return res.status(400).json({
            message: "Title and content are required.",
        });
    }

    if (title.trim().length > 200) {
        return res.status(400).json({
            message: "Title must not exceed 200 characters.",
        });
    }

    if (content.trim().length > 5000) {
        return res.status(400).json({
            message: "Content must not exceed 5000 characters.",
        });
    }

    if (visibility !== "public" && visibility !== "plotmates-only") {
        return res.status(400).json({
            message: "Visibility must be public or plotmates-only.",
        });
    }

    try {
        const result = await pool.query(
            `INSERT INTO grow_logs (user_id, title, content, visibility)
             VALUES ($1, $2, $3, $4)
             RETURNING id, user_id, title, content, visibility, created_at`,
            [req.user.id, title.trim(), content.trim(), visibility]
        );

        return res.status(201).json({
            message: "Grow log created successfully.",
            grow_log: result.rows[0],
        });
    } catch (error) {
        return res.status(500).json({
            message: "An unexpected error occurred. Please try again.",
        });
    }
});

app.get("/users", verifyToken, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT id, username, email FROM users WHERE id <> $1 ORDER BY username ASC",
            [req.user.id]
        );
        return res.json({ users: result.rows });
    } catch (error) {
        return res.status(500).json({ message: "Something went wrong." });
    }
});

app.post("/plotmates", verifyToken, async (req, res) => {
    const { receiver_id } = req.body || {};

    if (!Number.isInteger(receiver_id) || receiver_id <= 0) {
        return res.status(400).json({
            message: "receiver_id must be a positive integer.",
        });
    }

    if (receiver_id === req.user.id) {
        return res.status(400).json({
            message: "You cannot send a plotmate request to yourself.",
        });
    }

    try {
        const receiver = await pool.query(
            "SELECT id FROM users WHERE id = $1",
            [receiver_id]
        );

        if (receiver.rows.length === 0) {
            return res.status(404).json({
                message: "Receiver not found.",
            });
        }

        const existing = await pool.query(
            `SELECT id FROM plotmates
             WHERE (requester_id = $1 AND receiver_id = $2)
                OR (requester_id = $2 AND receiver_id = $1)`,
            [req.user.id, receiver_id]
        );

        if (existing.rows.length > 0) {
            return res.status(409).json({
                message: "A plotmate request already exists between these users.",
            });
        }

        const result = await pool.query(
            `INSERT INTO plotmates (requester_id, receiver_id)
             VALUES ($1, $2)
             RETURNING id, requester_id, receiver_id, status, created_at`,
            [req.user.id, receiver_id]
        );

        return res.status(201).json({
            message: "Plotmate request sent.",
            plotmate: result.rows[0],
        });
    } catch (error) {
        return res.status(500).json({
            message: "An unexpected error occurred. Please try again.",
        });
    }
});

app.get("/plotmates", verifyToken, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                p.id,
                p.requester_id,
                ru.username AS requester_username,
                p.receiver_id,
                rv.username AS receiver_username,
                p.status,
                p.created_at
             FROM plotmates AS p
             JOIN users AS ru ON p.requester_id = ru.id
             JOIN users AS rv ON p.receiver_id = rv.id
             WHERE p.requester_id = $1 OR p.receiver_id = $1
             ORDER BY p.created_at DESC`,
            [req.user.id]
        );

        return res.json({ plotmates: result.rows });
    } catch (error) {
        console.error("GET /plotmates error:", error.message, error.code);

        return res.status(500).json({
            message: "An unexpected error occurred. Please try again.",
        });
    }
});

app.patch("/plotmates/:id/accept", verifyToken, async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Invalid plotmate id." });
    }

    try {
        const result = await pool.query(
            `UPDATE plotmates
             SET status = 'accepted'
             WHERE id = $1
               AND receiver_id = $2
               AND status = 'pending'
             RETURNING id, requester_id, receiver_id, status`,
            [id, req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Request not found, not yours to accept, or already handled.",
            });
        }

        return res.json({
            message: "Plotmate request accepted.",
            plotmate: result.rows[0],
        });
    } catch (error) {
        return res.status(500).json({ message: "Something went wrong." });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});