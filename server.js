require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(express.json());
app.use(cors());

// Initialize Supabase Admin Client (Service Role Key stays secure on the backend)
const supabase = createClient(
    process.env.SUPABASE_URL, 
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

const TWO_FACTOR_API_KEY = process.env.TWO_FACTOR_API_KEY;

// 1. ENDPOINT: Send OTP (Using your approved custom template)
app.post('/api/send-otp', async (req, res) => {
    const { phone } = req.body;

    if (!phone || phone.length !== 10) {
        return res.status(400).json({ error: "Please provide a valid 10-digit mobile number" });
    }

    try {
        // Appended your approved 'tth_otp_login' template name to force SMS delivery
        const url = `https://2factor.in/API/V1/${TWO_FACTOR_API_KEY}/SMS/${phone}/AUTOGEN/tth_otp_login`;
        const response = await axios.get(url);

        if (response.data.Status === 'Success') {
            // response.data.Details contains the Session ID needed for verification
            return res.status(200).json({ 
                success: true, 
                sessionId: response.data.Details 
            });
        } else {
            return res.status(400).json({ error: "Failed to dispatch OTP via gateway" });
        }
    } catch (error) {
        console.error("Send OTP error:", error);
        return res.status(500).json({ error: "Internal server error" });
    }
});

// 2. ENDPOINT: Verify OTP & Upsert User in Supabase
app.post('/api/verify-otp', async (req, res) => {
    const { phone, sessionId, userEnteredOtp } = req.body;

    try {
        // Verify with 2Factor API
        const verifyUrl = `https://2factor.in/API/V1/${TWO_FACTOR_API_KEY}/SMS/VERIFY/${sessionId}/${userEnteredOtp}`;
        const response = await axios.get(verifyUrl);

        if (response.data.Status === "Success") {
            
            // Check if user already exists in Supabase
            let { data: existingUser, error: fetchError } = await supabase
                .from('users')
                .select('*')
                .eq('phone', phone)
                .single();

            let currentUser = existingUser;

            // If new user, automatically register them in Supabase (Upsert)
            if (!currentUser) {
                const { data: newUser, error: insertError } = await supabase
                    .from('users')
                    .insert([{ phone: phone }])
                    .select()
                    .single();

                if (insertError) throw new Error("Database insertion failed");
                currentUser = newUser;
            }

            return res.status(200).json({ 
                success: true, 
                message: "Authentication successful",
                user: currentUser 
            });

        } else {
            return res.status(400).json({ error: "Invalid or expired OTP code" });
        }
    } catch (error) {
        console.error("Verification error:", error);
        return res.status(500).json({ error: "Internal server error" });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Auth server running on port ${PORT}`));