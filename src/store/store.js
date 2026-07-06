import { configureStore } from "@reduxjs/toolkit";
import fundingReducer from "./apiSlice";

const store = configureStore({
  reducer: {
    funding: fundingReducer,
  },
});

export default store;
