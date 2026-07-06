import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'

const s3Client = new S3Client({
  region: import.meta.env.VITE_AWS_REGION,
  credentials: {
    accessKeyId: import.meta.env.VITE_AWS_ACCESS_KEY,
    secretAccessKey: import.meta.env.VITE_AWS_SECRET_KEY,
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
})

export const uploadFileToS3 = async (file, folder) => {
  const fileName = `${Date.now()}-${file.name.replace(/\s+/g, '-')}`
  const fileKey = `${folder}/${fileName}`

  const arrayBuffer = await file.arrayBuffer()
  const fileBody = new Uint8Array(arrayBuffer)

  const command = new PutObjectCommand({
    Bucket: import.meta.env.VITE_AWS_BUCKET_NAME,
    Key: fileKey,
    Body: fileBody,
    ContentType: file.type,
  })

  try {
    await s3Client.send(command)
    return `https://${import.meta.env.VITE_AWS_BUCKET_NAME}.s3.${import.meta.env.VITE_AWS_REGION}.amazonaws.com/${fileKey}`
  } catch (error) {
    console.error('S3 Upload Error:', error)
    throw error
  }
}

export const uploadFileToS32 = async (file, folder) => {
  const fileName = `${file.name}`
  const fileKey = `${folder}/${fileName}`

  const arrayBuffer = await file.arrayBuffer()
  const fileBody = new Uint8Array(arrayBuffer)

  const command = new PutObjectCommand({
    Bucket: import.meta.env.VITE_AWS_BUCKET_NAME,
    Key: fileKey,
    Body: fileBody,
    ContentType: file.type,
  })

  await s3Client.send(command)
  return fileKey
}

export const dataUrlToBlob = (dataUrl) => {
  const parts = dataUrl.split(',')
  const mime = parts[0].match(/:(.*?);/)[1]
  const bstr = atob(parts[1])
  const n = bstr.length
  const u8arr = new Uint8Array(n)
  for (let i = 0; i < n; i++) u8arr[i] = bstr.charCodeAt(i)
  return new Blob([u8arr], { type: mime })
}
