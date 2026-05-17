import express from 'express';
import fetch from 'node-fetch';
import Candidate from '../models/Candidate.js';

const router = express.Router();


// =============================
// ADD CANDIDATE
// =============================
router.post('/candidates', async (req, res) => {
  try {
    const newCand = new Candidate(req.body);
    const savedCand = await newCand.save();

    res.status(201).json(savedCand);

  } catch (err) {
    console.error("Candidate Save Error:", err);

    res.status(400).json({
      error: err.message
    });
  }
});


// =============================
// GET ALL CANDIDATES
// =============================
router.get('/candidates', async (req, res) => {
  try {
    const cands = await Candidate.find();

    res.json(cands);

  } catch (err) {
    console.error("Fetch Candidates Error:", err);

    res.status(500).json({
      error: err.message
    });
  }
});


// =============================
// BASIC MATCHING
// =============================
router.post('/match', async (req, res) => {
  try {

    const { requiredSkills, minExperience } = req.body;

    const cands = await Candidate.find();

    const matched = cands
      .map(cand => {

        // safety check
        const skills = cand.skills || [];

        const hits = skills.filter(skill =>
          requiredSkills.includes(skill)
        );

        const score = requiredSkills.length
          ? (hits.length / requiredSkills.length) * 100
          : 0;

        return {
          ...cand._doc,
          matchScore: Math.round(score)
        };
      })

      .filter(cand =>
        cand.experience >= minExperience
      )

      .sort((a, b) =>
        b.matchScore - a.matchScore
      );

    res.json(matched);

  } catch (err) {

    console.error("Matching Error:", err);

    res.status(500).json({
      error: err.message
    });
  }
});


// =============================
// AI SHORTLISTING
// =============================
router.post('/ai/shortlist', async (req, res) => {

  try {

    const { requiredSkills, minExperience } = req.body;

    // validation
    if (!requiredSkills || !Array.isArray(requiredSkills)) {
      return res.status(400).json({
        error: "requiredSkills must be an array"
      });
    }

    const cands = await Candidate.find();

    const simplifiedCandidates = cands.map(c => ({
      name: c.name,
      skills: c.skills || [],
      experience: c.experience
    }));


    const prompt = `
Job requires:
Skills: ${requiredSkills.join(', ')}
Minimum Experience: ${minExperience}+ years

Candidates:
${JSON.stringify(simplifiedCandidates, null, 2)}

Rank the best candidates and explain why.
`;



    const response = await fetch(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",

        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "http://localhost:5000",
          "X-Title": "Candidate Shortlisting System"
        },

        body: JSON.stringify({

          model: "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free",

          messages: [
            {
              role: "user",
              content: prompt
            }
          ]

        })
      }
    );


    const data = await response.json();

    console.log("OPENROUTER RESPONSE:");
    console.log(JSON.stringify(data, null, 2));


    // API failure
    if (!response.ok) {

      return res.status(response.status).json({
        error: "OpenRouter API Error",
        details: data
      });
    }


    // invalid AI response
    if (
      !data ||
      !data.choices ||
      !Array.isArray(data.choices) ||
      data.choices.length === 0
    ) {

      return res.status(500).json({
        error: "Invalid response from OpenRouter",
        details: data
      });
    }


    res.json({
      aiRecommendation:
        data.choices[0].message.content
    });

  } catch (err) {

    console.error("AI Shortlist Error:", err);

    res.status(500).json({
      error: err.message
    });
  }
});


export default router;