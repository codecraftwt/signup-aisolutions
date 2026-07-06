export const uploadBinaryToS3 = async (uploadUrl, file) => {
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
    },
    body: file,
  })

  if (!response.ok) {
    const errorBody = await response.text()
    console.error('S3 Upload Error Body:', errorBody)
    throw new Error(`Failed to upload to S3: ${response.statusText}`)
  }

  return response
}
