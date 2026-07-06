import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";

const API_URL = import.meta.env.VITE_SF_API_URL;
const API_BACKUP_URL = import.meta.env.VITE_SF_API_FALLBACK_URL;
const API_TOKEN_URL = import.meta.env.VITE_API_TOKEN_URL;
const SF_CLIENT_ID = import.meta.env.VITE_SF_CLIENT_ID;
const SF_CLIENT_SECRET = import.meta.env.VITE_SF_CLIENT_SECRET;
const SF_INSTANCE = import.meta.env.VITE_API_URL;

const isTokenOrAuthMessage = (msg) =>
  /token|unauthorized|session|expired|401|403|bearer|authenticate|no access token/i.test(
    String(msg).toLowerCase()
  );

export const fetchSalesforceToken = createAsyncThunk(
  "funding/fetchToken",
  async (_, { rejectWithValue }) => {
    try {
      const response = await axios.post(`${API_TOKEN_URL}api/token`, {
        SF_INSTANCE: SF_INSTANCE,
        CLIENT_ID: SF_CLIENT_ID,
        CLIENT_SECRET: SF_CLIENT_SECRET,
      });
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch token"
      );
    }
  }
);

export const submitFundingData = createAsyncThunk(
  "funding/submitData",
  async (payload, { getState, rejectWithValue }) => {
    try {
      const token = getState().funding.salesforceToken;
      if (!token) return rejectWithValue("No access token found.");

      const response = await axios.post(API_URL, payload, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      return response.data;
    } catch (error) {
      const msg =
        error.response?.data?.message || error.message || "Submission failed";
      if (!isTokenOrAuthMessage(msg)) {
        // Surface non-auth errors to the caller
      }
      return rejectWithValue(msg);
    }
  }
);

export const fetchDocumentUploadUrl = createAsyncThunk(
  "funding/fetchDocumentUploadUrl",
  async (payload, { getState, rejectWithValue }) => {
    try {
      const token = getState().funding.salesforceToken;
      if (!token) return rejectWithValue("No access token found.");

      const response = await axios.post(
        `${SF_INSTANCE}/services/apexrest/salesforce/mainapplication/api/fundingdata`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || error.message || "Failed to get upload URL"
      );
    }
  }
);

export const submitToBackupApi = createAsyncThunk(
  "funding/submitBackup",
  async (payload, { rejectWithValue }) => {
    try {
      const response = await axios.post(API_BACKUP_URL, payload, {
        headers: { "Content-Type": "application/json" },
      });
      return response.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || error.message || "Backup submission also failed"
      );
    }
  }
);

const fundingSlice = createSlice({
  name: "funding",
  initialState: {
    salesforceToken: null,
    status: "idle",
    error: null,
  },
  reducers: {
    clearError: (state) => {
      state.error = null;
    },
    resetToken: (state) => {
      state.salesforceToken = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchSalesforceToken.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchSalesforceToken.fulfilled, (state, action) => {
        state.status = "succeeded";
        state.salesforceToken = action.payload.access_token;
      })
      .addCase(fetchSalesforceToken.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload;
      })
      .addCase(submitFundingData.pending, (state) => {
        state.status = "loading";
      })
      .addCase(submitFundingData.fulfilled, (state) => {
        state.status = "succeeded";
      })
      .addCase(submitFundingData.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload;
      });
  },
});

export const { clearError, resetToken } = fundingSlice.actions;
export default fundingSlice.reducer;
